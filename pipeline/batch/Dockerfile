# 댕댕 인사이트 배치 이미지: Airflow 2.10.5 + Java 17 + PySpark 3.5 + PostgreSQL JDBC.
# Spark는 local[2]로 Airflow 작업 프로세스 안에서 돈다. PySpark에 든 Hadoop 3.3 클라이언트가
# hdfs:// 로 HDFS 3.4 이름 노드와 이야기한다. arm64(OCI)와 amd64 모두 빌드된다.
FROM apache/airflow:2.10.5-python3.12

ARG PYSPARK_VERSION=3.5.10
ARG PG_JDBC_VERSION=42.7.15
# Maven Central에서 받은 jar의 sha256 (공개 sha1 b914f940d45e3a661e9faab38b0091f432b65c27도 함께 확인)
ARG PG_JDBC_SHA256=9776fca62dfc84f312d5c1aff9791f6f3cf56d518a8eca4a3a8dca7a95ef8881
ARG PG_JDBC_SHA1=b914f940d45e3a661e9faab38b0091f432b65c27

USER root
RUN set -eux; \
    mkdir -p /usr/share/man/man1; \
    apt-get update; \
    apt-get install -y --no-install-recommends openjdk-17-jre-headless; \
    apt-get clean; rm -rf /var/lib/apt/lists/*; \
    ln -s "$(dirname "$(dirname "$(readlink -f "$(command -v java)")")")" /usr/lib/jvm/java-17; \
    mkdir -p /opt/insight/jars; \
    curl -fsSL --retry 3 -o /opt/insight/jars/postgresql.jar \
        "https://repo1.maven.org/maven2/org/postgresql/postgresql/${PG_JDBC_VERSION}/postgresql-${PG_JDBC_VERSION}.jar"; \
    echo "${PG_JDBC_SHA256}  /opt/insight/jars/postgresql.jar" | sha256sum -c -; \
    echo "${PG_JDBC_SHA1}  /opt/insight/jars/postgresql.jar" | sha1sum -c -; \
    chown -R airflow:root /opt/insight

ENV JAVA_HOME=/usr/lib/jvm/java-17 \
    PYTHONPATH=/opt/insight \
    INSIGHT_JDBC_JAR=/opt/insight/jars/postgresql.jar \
    INSIGHT_SPARK_LOG4J=/opt/insight/conf/log4j2.properties \
    PYSPARK_PYTHON=python \
    TZ=Asia/Seoul

USER airflow
# Airflow 버전을 고정해 두고 PySpark만 더한다(psycopg2는 Airflow 이미지에 이미 있다).
RUN pip install --no-cache-dir "apache-airflow==2.10.5" "pyspark==${PYSPARK_VERSION}" "pytest==8.3.5"

# 기본 코드는 이미지에도 넣는다. compose는 같은 경로에 읽기 전용으로 덮어 붙여 rsync만으로 바뀐다.
COPY --chown=airflow:root conf/log4j2.properties /opt/insight/conf/log4j2.properties
COPY --chown=airflow:root jobs /opt/insight/jobs
COPY --chown=airflow:root tests /opt/insight/tests
COPY --chown=airflow:root tools /opt/insight/tools
COPY --chown=airflow:root dags /opt/airflow/dags
