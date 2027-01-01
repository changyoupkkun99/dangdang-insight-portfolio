"""댕댕 인사이트 일 배치 작업 모듈.

- dates, metrics, patterns: Spark·DB 없이 도는 순수 함수(맥에서 pytest로 시험).
- spark_util, hdfs_store, spark_aggs: Spark·HDFS 도우미.
- load_hdfs, aggregate, trend, recommend, compact: Airflow 작업 하나씩. 각각 run(target, options)를 갖는다.
- runner: Airflow 작업에서 부르는 입구. insight.batch_run에 시작·끝을 남긴다.
"""
