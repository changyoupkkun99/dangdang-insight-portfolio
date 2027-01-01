#!/usr/bin/env bash
# insight-namenode / insight-datanode 시작 스크립트.
# 이름 노드는 처음 시작할 때(메타데이터 폴더가 비어 있을 때)만 포맷한다. 다시 시작해도 데이터는 그대로다.
set -euo pipefail

role="${1:-namenode}"
name_dir=/hadoop/dfs/name

case "$role" in
  namenode)
    if [ ! -f "${name_dir}/current/VERSION" ]; then
      echo "[insight-namenode] 첫 시작: 이름 노드를 포맷한다 (${name_dir})"
      hdfs namenode -format -nonInteractive -clusterId "${HDFS_CLUSTER_ID:-dangdang-insight}"
    else
      echo "[insight-namenode] 기존 메타데이터로 시작한다"
    fi
    exec hdfs namenode
    ;;
  datanode)
    exec hdfs datanode
    ;;
  *)
    exec "$@"
    ;;
esac
