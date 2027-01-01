"""모델.

파이프라인 표(insight 스키마)는 수집기·Flink·Airflow+Spark가 쓰고 웹은 읽기만 한다(F1309):
`managed = False`라 Django 마이그레이션이 만들거나 바꾸지 않는다. 정의는 db/init/001_insight.sql이 기준이다.
웹 자기 표(AI 요약 보관, AI 사용량)만 Django가 만든다(public 스키마).
"""
from django.db import models


def _insight(table: str) -> str:
    # PostgreSQL에서 "insight"."table"로 인용되게 하는 관용 표기
    return f'insight"."{table}'


class Walker(models.Model):
    user_key = models.CharField(max_length=64, primary_key=True)
    is_active = models.BooleanField()
    first_seen_at = models.DateTimeField()
    processed_at = models.DateTimeField()
    updated_at = models.DateTimeField()

    class Meta:
        managed = False
        db_table = _insight("walker")


class StepDaily(models.Model):
    # 복합 기본 키(user_key, stat_date). Django 5.2 CompositePrimaryKey로 표현한다.
    pk = models.CompositePrimaryKey("user_key", "stat_date")
    user_key = models.CharField(max_length=64)
    stat_date = models.DateField()
    steps = models.IntegerField()
    quality_flag = models.TextField()
    weekday = models.SmallIntegerField()
    is_weekend = models.BooleanField()
    activity_level = models.TextField()
    keywords = models.TextField()
    source_updated_at = models.DateTimeField()
    processed_at = models.DateTimeField()
    updated_at = models.DateTimeField()

    class Meta:
        managed = False
        db_table = _insight("step_daily")


class StepInterval(models.Model):
    pk = models.CompositePrimaryKey("user_key", "stat_date", "bucket_start")
    user_key = models.CharField(max_length=64)
    stat_date = models.DateField()
    bucket_start = models.TimeField()
    steps = models.IntegerField()
    quality_flag = models.TextField()
    hour = models.SmallIntegerField()
    day_part = models.TextField()
    is_weekend = models.BooleanField()
    source_updated_at = models.DateTimeField()
    processed_at = models.DateTimeField()
    updated_at = models.DateTimeField()

    class Meta:
        managed = False
        db_table = _insight("step_interval")


class UserMetric(models.Model):
    pk = models.CompositePrimaryKey("snapshot_date", "user_key")
    snapshot_date = models.DateField()
    user_key = models.CharField(max_length=64)
    window_start = models.DateField()
    window_end = models.DateField()
    active_days = models.SmallIntegerField()
    total_steps = models.BigIntegerField()
    avg_steps = models.IntegerField()
    weekday_avg = models.IntegerField(null=True)
    weekend_avg = models.IntegerField(null=True)
    peak_hour = models.SmallIntegerField(null=True)
    peak_day_part = models.TextField(null=True)
    best_date = models.DateField(null=True)
    best_steps = models.IntegerField(null=True)
    prev_avg_steps = models.IntegerField(null=True)
    peer_eligible = models.BooleanField()
    percentile = models.DecimalField(max_digits=5, decimal_places=1, null=True)
    computed_at = models.DateTimeField()

    class Meta:
        managed = False
        db_table = _insight("user_metric")


class PeerDistribution(models.Model):
    snapshot_date = models.DateField(primary_key=True)
    peers = models.IntegerField()
    avg_steps = models.IntegerField()
    p10 = models.IntegerField()
    p25 = models.IntegerField()
    p50 = models.IntegerField()
    p75 = models.IntegerField()
    p90 = models.IntegerField()
    weekday_avg = models.IntegerField(null=True)
    weekend_avg = models.IntegerField(null=True)
    peak_hour = models.SmallIntegerField(null=True)
    computed_at = models.DateTimeField()

    class Meta:
        managed = False
        db_table = _insight("peer_distribution")


class WeeklyTrend(models.Model):
    pk = models.CompositePrimaryKey("user_key", "week_start")
    user_key = models.CharField(max_length=64)
    week_start = models.DateField()
    total_steps = models.BigIntegerField()
    active_days = models.SmallIntegerField()
    avg_steps = models.IntegerField()
    computed_at = models.DateTimeField()

    class Meta:
        managed = False
        db_table = _insight("weekly_trend")


class WeeklyOverall(models.Model):
    week_start = models.DateField(primary_key=True)
    walkers = models.IntegerField()
    avg_steps = models.IntegerField()
    computed_at = models.DateTimeField()

    class Meta:
        managed = False
        db_table = _insight("weekly_overall")


class SimilarWalker(models.Model):
    pk = models.CompositePrimaryKey("user_key", "rank")
    user_key = models.CharField(max_length=64)
    rank = models.SmallIntegerField()
    similar_key = models.CharField(max_length=64)
    score = models.FloatField()
    reasons = models.JSONField()
    similar_avg_steps = models.IntegerField()
    similar_peak_day_part = models.TextField(null=True)
    computed_at = models.DateTimeField()

    class Meta:
        managed = False
        db_table = _insight("similar_walker")


class CollectCheckpoint(models.Model):
    source = models.TextField(primary_key=True)
    last_updated_at = models.DateTimeField(null=True)
    last_run_at = models.DateTimeField(null=True)
    last_sent = models.IntegerField()
    total_sent = models.BigIntegerField()
    last_error = models.TextField(null=True)

    class Meta:
        managed = False
        db_table = _insight("collect_checkpoint")


class IndexCheckpoint(models.Model):
    index_name = models.TextField(primary_key=True)
    last_updated_at = models.DateTimeField(null=True)
    last_run_at = models.DateTimeField(null=True)
    last_indexed = models.IntegerField()
    last_deleted = models.IntegerField()
    last_error = models.TextField(null=True)

    class Meta:
        managed = False
        db_table = _insight("index_checkpoint")


class BatchRun(models.Model):
    run_id = models.BigIntegerField(primary_key=True)
    dag_id = models.TextField()
    task_id = models.TextField()
    target_date = models.DateField()
    status = models.TextField()
    rows_in = models.BigIntegerField(null=True)
    rows_out = models.BigIntegerField(null=True)
    detail = models.JSONField()
    started_at = models.DateTimeField()
    finished_at = models.DateTimeField(null=True)

    class Meta:
        managed = False
        db_table = _insight("batch_run")


# ── 웹 자기 표 ──────────────────────────────────────────────────────


class AiSummary(models.Model):
    """AI 요약·답 결과. 같은 요약을 다시 만들지 않으려고 30일 보관(처리방침 4항)."""

    KIND_SUMMARY = "summary"
    KIND_ASK = "ask"
    # 산책 일기 AI 호출 횟수만 세는 줄(result는 비워 둔다: 일기 내용·질문·답을 저장하지 않는다)
    KIND_DIARY = "diary"

    user_key = models.CharField(max_length=64, db_index=True)
    kind = models.CharField(max_length=16)
    basis_date = models.DateField()  # 어느 날까지의 통계로 만들었나
    input_hash = models.CharField(max_length=64)  # 같은 입력이면 다시 부르지 않는다
    result = models.JSONField()
    model = models.CharField(max_length=64)
    input_tokens = models.IntegerField(default=0)
    output_tokens = models.IntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = "insight_ai_summary"
        indexes = [models.Index(fields=["user_key", "kind", "input_hash"])]


class AiUsage(models.Model):
    """AI 호출 한 번의 비용 기록(계정 키 없이). 월 예산과 하루 상한을 여기서 센다."""

    day = models.DateField(db_index=True)
    kind = models.CharField(max_length=16)
    model = models.CharField(max_length=64)
    input_tokens = models.IntegerField()
    output_tokens = models.IntegerField()
    cost_usd = models.DecimalField(max_digits=10, decimal_places=6)
    ok = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "insight_ai_usage"
