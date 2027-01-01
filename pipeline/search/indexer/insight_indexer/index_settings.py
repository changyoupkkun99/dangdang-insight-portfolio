"""색인 insight-step-daily 설정과 매핑. nori 형태소 분석 + 자동완성용 edge n-gram 보조 필드."""

INDEX_BODY = {
    "settings": {
        "number_of_shards": 1,
        "number_of_replicas": 0,  # 단일 노드
        "analysis": {
            "tokenizer": {
                "ko_nori_tok": {"type": "nori_tokenizer", "decompound_mode": "mixed", "discard_punctuation": True},
            },
            "filter": {
                "ko_pos": {"type": "nori_part_of_speech"},  # 조사·어미 등 기본 불용 품사 제거
                "prefix_ngram": {"type": "edge_ngram", "min_gram": 1, "max_gram": 12},
            },
            "analyzer": {
                "ko_nori": {"type": "custom", "tokenizer": "ko_nori_tok",
                            "filter": ["ko_pos", "nori_readingform", "lowercase"]},
                "ko_prefix": {"type": "custom", "tokenizer": "ko_nori_tok",
                              "filter": ["ko_pos", "nori_readingform", "lowercase", "prefix_ngram"]},
                "kw_prefix": {"type": "custom", "tokenizer": "keyword", "filter": ["lowercase", "prefix_ngram"]},
                "kw_lower": {"type": "custom", "tokenizer": "keyword", "filter": ["lowercase"]},
            },
        },
    },
    "mappings": {
        "dynamic": "strict",
        "properties": {
            "user_key": {"type": "keyword"},
            "stat_date": {"type": "date", "format": "yyyy-MM-dd"},
            "steps": {"type": "integer"},
            "weekday": {"type": "byte"},
            "weekday_name": {"type": "keyword"},
            "is_weekend": {"type": "boolean"},
            "activity_level": {"type": "keyword"},
            "peak_day_part": {"type": "keyword"},
            "peak_hour": {"type": "integer"},
            # 자동완성: keywords.prefix 에 '아주' '토요' 처럼 앞부분으로 찾는다
            "keywords": {
                "type": "keyword",
                "fields": {"prefix": {"type": "text", "analyzer": "kw_prefix", "search_analyzer": "kw_lower"}},
            },
            "text": {
                "type": "text",
                "analyzer": "ko_nori",
                "fields": {"prefix": {"type": "text", "analyzer": "ko_prefix", "search_analyzer": "ko_nori"}},
            },
            "indexed_at": {"type": "date"},
        },
    },
}
