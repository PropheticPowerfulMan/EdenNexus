from django.contrib import admin
from .models import Course, Lesson, Enrollment, Certificate


class LessonInline(admin.StackedInline):
    model = Lesson
    extra = 0


@admin.register(Course)
class CourseAdmin(admin.ModelAdmin):
    list_display = ["title", "category", "status", "institution"]
    list_filter = ["status", "category", "institution"]
    search_fields = ["title", "title_fr"]
    inlines = [LessonInline]


admin.site.register(Enrollment)
admin.site.register(Certificate)

