"""Airflow 웹 UI 설정 (ui 프로필에서 화면 캡처할 때만 띄운다).

127.0.0.1에만 열리므로 로그인 없이 읽기 전용(Viewer) 화면을 보여 준다.
DAG 실행·설정 변경은 로그인한 관리자만 할 수 있고, 관리자 계정은 만들지 않는다(실행은 CLI로 한다).
"""
from flask_appbuilder.const import AUTH_DB

AUTH_TYPE = AUTH_DB
AUTH_ROLE_PUBLIC = "Viewer"
WTF_CSRF_ENABLED = True
