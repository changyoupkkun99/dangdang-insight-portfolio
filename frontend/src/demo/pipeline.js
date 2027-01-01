// 파이프라인 화면의 예시 값. 서버가 없는 체험판과 개발 서버(VITE_FIXTURES=1)가 쓴다.
// 새벽 배치 한 번: [작업, 시작(초), 끝(초), 건수]
const BATCH = [['load_hdfs', 0, 99, 44464], ['aggregate', 101, 144, 110], ['trend', 146, 179, 432], ['recommend', 182, 225, 414], ['compact', 227, 227, 0]]

export function makePipeline(today) {
  const ago = (min) => new Date(Date.now() - min * 60000).toISOString()
  const at = (sec) => new Date(Date.parse(`${today}T03:30:02+09:00`) + sec * 1000).toISOString()
  return {
    generated_at: new Date().toISOString(),
    stages: [
      { key: 'collect', name: '수집기', tech: 'Python → Kafka', status: 'ok', count: 91333, count_label: '보낸 메시지(누적)', latest_at: ago(1), detail: [{ source: 'step_daily', last_sent: 0, total_sent: 5703, error: false }] },
      { key: 'kafka', name: 'Kafka', tech: 'insight.* 토픽 3개', status: 'ok', count: 91333, count_label: '토픽 끝 오프셋 합', latest_at: null, detail: [{ topic: 'insight.walker' }, { topic: 'insight.step.daily' }, { topic: 'insight.step.interval' }] },
      { key: 'flink', name: 'Flink 정제·적재', tech: 'Flink SQL → PostgreSQL', status: 'ok', count: 44553, count_label: '서비스 원본 행', latest_at: ago(2), detail: { walkers: 133 } },
      { key: 'hdfs', name: 'HDFS', tech: '날짜 파티션(Parquet)', status: 'ok', count: 208, count_label: '날짜·월 폴더', latest_at: ago(330), detail: { latest_day: today, day_folders: 208, month_folders: 0 } },
      { key: 'batch', name: 'Airflow + Spark', tech: '매일 03:30 일 배치', status: 'ok', count: 45420, count_label: '마지막 실행 출력 행', latest_at: at(228), detail: BATCH.map(([task, from, to, rows]) => ({ task, target_date: today, status: 'success', rows_in: rows, rows_out: rows, started_at: at(from), finished_at: at(to) })) },
      { key: 'search', name: 'Elasticsearch', tech: 'nori 색인', status: 'ok', count: 2148, count_label: '색인 문서', latest_at: ago(1), detail: { last_indexed: 0 } },
      { key: 'recommend', name: '비슷한 산책러', tech: 'pgvector 코사인', status: 'ok', count: 414, count_label: '추천 쌍', latest_at: at(227), detail: { patterns: 72 } },
    ],
    ai: { configured: false, model: null, month_spent_usd: 0, month_budget_usd: 10, today_calls: 0, today_call_limit: 300 },
    sync: { stale: false, reason: null, last_sync_at: ago(4) },
  }
}
