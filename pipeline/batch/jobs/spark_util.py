"""SparkSession과 HDFS 파일 조작 도우미.

Spark는 local[2], 드라이버 메모리 576m(최대 768m), 서울 시간대, 웹 UI 끔, 경고 이상 로그만.
"""
from __future__ import annotations

import os

MAX_DRIVER_MEMORY_MB = 768


def _driver_memory() -> str:
    value = os.environ.get("INSIGHT_SPARK_DRIVER_MEMORY", "576m").strip().lower()
    mb = int(value[:-1]) * (1024 if value.endswith("g") else 1) if value[-1] in "mg" else int(value) // (1024 * 1024)
    if mb > MAX_DRIVER_MEMORY_MB:
        raise ValueError(f"드라이버 메모리는 {MAX_DRIVER_MEMORY_MB}m 이하로 둔다: {value}")
    return f"{mb}m"


def get_spark(app_name: str):
    from pyspark.sql import SparkSession

    java_opts = "-XX:+UseSerialGC -XX:ReservedCodeCacheSize=64m -Duser.timezone=Asia/Seoul"
    log4j = os.environ.get("INSIGHT_SPARK_LOG4J")
    if log4j and os.path.exists(log4j):
        java_opts += f" -Dlog4j2.configurationFile=file:{log4j}"

    builder = (
        SparkSession.builder.appName(app_name)
        .master(os.environ.get("INSIGHT_SPARK_MASTER", "local[2]"))
        .config("spark.driver.memory", _driver_memory())
        .config("spark.driver.extraJavaOptions", java_opts)
        .config("spark.ui.enabled", "false")
        .config("spark.ui.showConsoleProgress", "false")
        .config("spark.sql.session.timeZone", "Asia/Seoul")
        .config("spark.sql.shuffle.partitions", "4")
        .config("spark.default.parallelism", "2")
        .config("spark.sql.adaptive.enabled", "true")
        .config("spark.sql.sources.partitionColumnTypeInference.enabled", "false")
        .config("spark.sql.sources.partitionOverwriteMode", "dynamic")
        .config("spark.sql.parquet.compression.codec", "snappy")
        .config("spark.hadoop.dfs.replication", "1")
        .config("spark.hadoop.dfs.client.block.write.replace-datanode-on-failure.enable", "false")
        .config("spark.hadoop.fs.trash.interval", "0")
    )
    jar = os.environ.get("INSIGHT_JDBC_JAR")
    if jar and os.path.exists(jar):
        builder = builder.config("spark.jars", jar)
    spark = builder.getOrCreate()
    spark.sparkContext.setLogLevel("WARN")
    return spark


# ── HDFS(또는 시험용 file://) 경로 조작: Hadoop FileSystem API를 그대로 쓴다 ──────────

def _fs(spark, path: str):
    jvm = spark.sparkContext._jvm
    jpath = jvm.org.apache.hadoop.fs.Path(path)
    fs = jpath.getFileSystem(spark.sparkContext._jsc.hadoopConfiguration())
    return fs, jpath


def exists(spark, path: str) -> bool:
    fs, p = _fs(spark, path)
    return bool(fs.exists(p))


def mkdirs(spark, path: str) -> None:
    fs, p = _fs(spark, path)
    fs.mkdirs(p)


def delete(spark, path: str) -> bool:
    fs, p = _fs(spark, path)
    if not fs.exists(p):
        return False
    return bool(fs.delete(p, True))


def rename(spark, src: str, dst: str) -> None:
    fs, s = _fs(spark, src)
    _, d = _fs(spark, dst)
    if not fs.rename(s, d):
        raise RuntimeError(f"HDFS 이름 바꾸기 실패: {src} → {dst}")


def parent(path: str) -> str:
    return path.rstrip("/").rsplit("/", 1)[0]


def list_partition_values(spark, root: str, key: str) -> list[str]:
    """root 바로 아래 key=값 폴더들의 값 목록(정렬). root가 없으면 빈 목록."""
    fs, p = _fs(spark, root)
    if not fs.exists(p):
        return []
    prefix = f"{key}="
    values = []
    for status in fs.listStatus(p):
        name = status.getPath().getName()
        if status.isDirectory() and name.startswith(prefix):
            values.append(name[len(prefix):])
    return sorted(values)


def count_files(spark, root: str) -> int:
    """root 아래(하위 폴더 포함) 데이터 파일 수. _SUCCESS 같은 표시 파일은 뺀다."""
    fs, p = _fs(spark, root)
    if not fs.exists(p):
        return 0
    it = fs.listFiles(p, True)
    n = 0
    while it.hasNext():
        name = it.next().getPath().getName()
        if not name.startswith(("_", ".")):
            n += 1
    return n


def replace_dir(spark, new_path: str, target: str, trash: str) -> None:
    """new_path 폴더를 target 자리에 바꿔 끼운다(옛 폴더는 trash로 옮긴 뒤 지움).

    HDFS의 이름 바꾸기는 메타데이터 연산이라 바꿔 끼우는 순간이 짧다.
    끼우기에 실패하면 옛 폴더를 되돌려 놓는다.
    """
    mkdirs(spark, parent(target))
    mkdirs(spark, parent(trash))
    had_old = exists(spark, target)
    if had_old:
        rename(spark, target, trash)
    try:
        rename(spark, new_path, target)
    except Exception:
        if had_old:
            rename(spark, trash, target)
        raise
    if had_old:
        delete(spark, trash)
