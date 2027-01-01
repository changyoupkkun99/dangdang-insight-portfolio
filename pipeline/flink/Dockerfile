# 댕댕 인사이트 Flink (JobManager·TaskManager·제출기 공용 이미지)
# 커넥터는 Maven Central에서 받아 SHA-1(Maven Central 게시값)과 SHA-256(고정값)을 둘 다 확인한다.
FROM flink:1.20.1-java17

ARG MAVEN=https://repo1.maven.org/maven2

# 제출기에서 REST 응답(JSON)을 읽는 데 jq를 쓴다. curl·envsubst는 기본 이미지에 있다.
RUN set -eux; \
    apt-get update; \
    apt-get install -y --no-install-recommends jq; \
    rm -rf /var/lib/apt/lists/*

# 형식: 경로 sha1 sha256
#  - Kafka SQL 커넥터 3.4.0-1.20 (Flink 1.20용 최신)
#  - JDBC 커넥터 3.4.0-1.20: 3.3.0부터 방언이 모듈로 나뉘어 core + postgres 두 개가 필요하다
#  - PostgreSQL JDBC 드라이버 42.7.15
RUN set -eux; \
    cd /opt/flink/lib; \
    while read -r path sha1 sha256; do \
        [ -n "$path" ] || continue; \
        file="$(basename "$path")"; \
        curl -fsSL --retry 3 -o "$file" "$MAVEN/$path"; \
        echo "$sha1  $file" | sha1sum -c -; \
        echo "$sha256  $file" | sha256sum -c -; \
    done <<'JARS'
org/apache/flink/flink-sql-connector-kafka/3.4.0-1.20/flink-sql-connector-kafka-3.4.0-1.20.jar 266330f8f26fec4957339b5ff31aa67b81c31462 b860724fd97d7da0901bfc3859680442f4c1aa2b35ab944407558b393a1cf93e
org/apache/flink/flink-connector-jdbc-core/3.4.0-1.20/flink-connector-jdbc-core-3.4.0-1.20.jar 7c3a78b7e70ff7a062e08d7227b739a2554cc56a 306dd85d5839071b46dabf57d57c2a39b10ceacd88a2bce215e06d64ce2e21b2
org/apache/flink/flink-connector-jdbc-postgres/3.4.0-1.20/flink-connector-jdbc-postgres-3.4.0-1.20.jar 3f44fcc74a68e50f3b0a6822a33fb708966641a2 ae9bb2bb8d5166754b3f1aa1e5e1973e9c134299beefe72d88b19e47c7c5065e
org/postgresql/postgresql/42.7.15/postgresql-42.7.15.jar b914f940d45e3a661e9faab38b0091f432b65c27 9776fca62dfc84f312d5c1aff9791f6f3cf56d518a8eca4a3a8dca7a95ef8881
JARS
RUN chown flink:flink /opt/flink/lib/*.jar

# 체크포인트 폴더(이름 있는 볼륨이 처음 만들어질 때 이 소유자를 물려받는다)
RUN mkdir -p /flink-checkpoints && chown flink:flink /flink-checkpoints

COPY --chmod=0755 bin/ /opt/insight/bin/
COPY sql/ /opt/insight/sql/

ENV TZ=UTC \
    LANG=C.UTF-8 \
    JAVA_TOOL_OPTIONS="-Duser.timezone=UTC -Dfile.encoding=UTF-8"
