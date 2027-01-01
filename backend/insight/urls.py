from django.urls import path, re_path

from . import views

urlpatterns = [
    path("health/", views.health, name="health"),
    path("config/", views.config, name="config"),
    path("me/", views.me, name="me"),
    path("me/overview/", views.overview, name="overview"),
    path("me/buddies/", views.buddies, name="buddies"),
    path("me/pets/", views.my_pets, name="pets"),
    path("me/summary/", views.summary, name="summary"),
    path("me/search/", views.search_view, name="search"),
    path("me/ask/", views.ask, name="ask"),
    path("diary/place-names/", views.diary_place_names, name="diary-place-names"),
    path("diary/pet-pose/", views.diary_pet_pose, name="diary-pet-pose"),
    path("diary/ask/", views.diary_ask, name="diary-ask"),
    path("diary/write/", views.diary_write, name="diary-write"),
    path("pipeline/status/", views.pipeline_status, name="pipeline-status"),
    # 그 밖의 /api/… 는 공통 오류 모양의 404
    re_path(r"^(?P<rest>.*)$", views.api_not_found),
]
