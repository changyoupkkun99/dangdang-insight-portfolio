from django.conf import settings
from django.contrib import admin
from django.urls import include, path, re_path

from insight import spa
from insight.errors import json_handler404, json_handler500

urlpatterns = [
    path("api/", include("insight.urls")),
    # /api/, /admin/, /static/ 을 뺀 나머지는 SPA(index.html)
    re_path(r"^(?!api/|api$|admin/|admin$|static/).*$", spa.index),
]

if settings.ENABLE_ADMIN:
    urlpatterns.insert(0, path("admin/", admin.site.urls))

handler404 = json_handler404
handler500 = json_handler500
