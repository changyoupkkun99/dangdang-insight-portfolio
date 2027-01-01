# 댕댕 인사이트 HDFS (이름 노드·데이터 노드 공용 이미지).
# 공식 apache/hadoop 이미지에는 arm64가 없어서, Apache가 올린 aarch64 배포본을 받아
# 공개된 sha512로 확인한 뒤 arm64 JRE 위에 올린다. 서버(OCI)는 aarch64다.
FROM eclipse-temurin:11-jre-jammy

ARG HADOOP_VERSION=3.4.3
# https://downloads.apache.org/hadoop/common/hadoop-3.4.3/hadoop-3.4.3-aarch64.tar.gz.sha512
ARG HADOOP_SHA512_ARM64=2f5c1719b801eedecc5bbed0d4c6d61d7c4850dbb5944fb79da24474f694cb5d0f00b07d1b54cade83f6ca492e1697225f47737cc1a4478ca04102062cf314d5

ENV HADOOP_HOME=/opt/hadoop \
    HADOOP_CONF_DIR=/opt/hadoop/etc/hadoop \
    HADOOP_LOG_DIR=/tmp/hadoop-logs \
    PATH=/opt/hadoop/bin:/opt/hadoop/sbin:$PATH \
    TZ=Asia/Seoul

# 받기 → 해시 확인 → 필요한 부분만 풀기 → 압축 파일 삭제를 한 층에서 끝내 이미지를 작게 둔다.
# 이름 노드·데이터 노드에 필요 없는 문서·YARN·MapReduce·도구(AWS SDK 등)·정적/C++ 클라이언트 라이브러리는 풀지 않는다.
RUN set -eux; \
    arch="$(dpkg --print-architecture)"; \
    if [ "$arch" != "arm64" ]; then echo "이 이미지는 aarch64 배포본만 받는다 (현재 $arch)" >&2; exit 1; fi; \
    apt-get update; \
    apt-get install -y --no-install-recommends curl ca-certificates; \
    rm -rf /var/lib/apt/lists/*; \
    file="hadoop-${HADOOP_VERSION}-aarch64.tar.gz"; \
    for base in https://dlcdn.apache.org/hadoop/common https://archive.apache.org/dist/hadoop/common; do \
        if curl -fSL --retry 3 -o /tmp/hadoop.tgz "${base}/hadoop-${HADOOP_VERSION}/${file}"; then break; fi; \
    done; \
    echo "${HADOOP_SHA512_ARM64}  /tmp/hadoop.tgz" | sha512sum -c -; \
    mkdir -p "${HADOOP_HOME}"; \
    tar -xzf /tmp/hadoop.tgz -C "${HADOOP_HOME}" --strip-components=1 \
        --exclude='hadoop-*/share/doc' \
        --exclude='hadoop-*/share/hadoop/yarn' \
        --exclude='hadoop-*/share/hadoop/mapreduce' \
        --exclude='hadoop-*/share/hadoop/tools' \
        --exclude='hadoop-*/share/hadoop/client' \
        --exclude='*-sources.jar' \
        --exclude='*-tests.jar' \
        --exclude='hadoop-*/lib/native/*.a' \
        --exclude='hadoop-*/lib/native/libhdfspp*' \
        --exclude='hadoop-*/lib/native/libnativetask*' \
        --exclude='hadoop-*/include'; \
    rm -f /tmp/hadoop.tgz; \
    # 시작 스크립트가 YARN·MapReduce 폴더가 있는지 확인하므로 빈 폴더만 남긴다
    mkdir -p "${HADOOP_HOME}/share/hadoop/yarn" "${HADOOP_HOME}/share/hadoop/mapreduce"; \
    groupadd -g 1000 hadoop; \
    useradd -u 1000 -g hadoop -m -s /bin/bash hadoop; \
    mkdir -p /hadoop/dfs/name /hadoop/dfs/data "${HADOOP_LOG_DIR}"; \
    chown -R hadoop:hadoop /hadoop "${HADOOP_LOG_DIR}"; \
    chmod 700 /hadoop/dfs/data; \
    hadoop version | head -1

COPY conf/core-site.xml conf/hdfs-site.xml conf/log4j.properties ${HADOOP_CONF_DIR}/
COPY entrypoint.sh /usr/local/bin/insight-hdfs
RUN chmod 755 /usr/local/bin/insight-hdfs

USER hadoop
WORKDIR /home/hadoop
ENTRYPOINT ["/usr/local/bin/insight-hdfs"]
CMD ["namenode"]
