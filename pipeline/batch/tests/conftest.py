"""pytest 설정: pipeline/batch를 import 경로에 넣어 `import jobs`가 되게 한다."""
import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
