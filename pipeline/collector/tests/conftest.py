import sys
from pathlib import Path

# tests/ 에서 바로 돌려도 insight_collector 를 찾게 한다(psycopg·confluent-kafka 없이 순수 로직만 시험)
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
