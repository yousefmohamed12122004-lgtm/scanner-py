from typing import Any

PNEUMONIA_RELATED_KEYS = {
    "Pneumonia",
    "Consolidation",
    "Infiltration",
    "Lung Opacity",
}

PATHOLOGY_INFO: dict[str, dict[str, str]] = {
    "Atelectasis": {
        "ar_name": "انخماص الرئة (Atelectasis)",
        "ar_desc": "يشير إلى انكماش جزئي أو عدم امتلاء كامل لبعض الحويصلات الهوائية في الرئة بالهواء.",
    },
    "Consolidation": {
        "ar_name": "تصلّد رئوي (Consolidation)",
        "ar_desc": "يعني امتلاء الفراغات الهوائية في جزء من الرئة بسوائل أو إفرازات، وقد يرتبط أحياناً بالالتهاب الرئوي.",
    },
    "Infiltration": {
        "ar_name": "ارتشاح رئوي (Infiltration)",
        "ar_desc": "ظهور كثافة أو تجمع غير معتاد داخل أنسجة الرئة قد يظهر في حالات العدوى أو الالتهاب.",
    },
    "Pneumothorax": {
        "ar_name": "استرواح الصدر (Pneumothorax)",
        "ar_desc": "تجمع هواء في الحيز المحيط بالرئة (التجويف الجنبي) قد يضغط على أنسجة الرئة.",
    },
    "Edema": {
        "ar_name": "وذمة رئوية (Edema)",
        "ar_desc": "تراكم سوائل داخل أنسجة الرئة والحويصلات الهوائية، وغالباً ما يحتاج لتقييم قلبي وتنفسي.",
    },
    "Emphysema": {
        "ar_name": "انتفاخ الرئة (Emphysema)",
        "ar_desc": "تمدد وتلف تدريجي في الحويصلات الهوائية يؤدي غالباً إلى زيادة احتباس الهواء في الرئتين.",
    },
    "Fibrosis": {
        "ar_name": "تليّف رئوي (Fibrosis)",
        "ar_desc": "وجود تندّب أو سماكة في أنسجة الرئة قد يؤثر على مرونتها.",
    },
    "Effusion": {
        "ar_name": "انصباب جنبي (Effusion)",
        "ar_desc": "تجمع سوائل في الغشاء المحيط بالرئة (التجويف الجنبي).",
    },
    "Pneumonia": {
        "ar_name": "التهاب رئوي (Pneumonia)",
        "ar_desc": "مؤشر أولي على أنماط بصرية قد تتوافق مع عدوى أو التهاب في أنسجة الرئة.",
    },
    "Pleural_Thickening": {
        "ar_name": "تسمّك الغشاء الجنبي (Pleural Thickening)",
        "ar_desc": "زيادة في سماكة الغشاء المحيط بالرئة قد تنتج عن التهابات سابقة أو تهيج مزمن.",
    },
    "Pleural Thickening": {
        "ar_name": "تسمّك الغشاء الجنبي (Pleural Thickening)",
        "ar_desc": "زيادة في سماكة الغشاء المحيط بالرئة قد تنتج عن التهابات سابقة أو تهيج مزمن.",
    },
    "Cardiomegaly": {
        "ar_name": "تضخم القلب (Cardiomegaly)",
        "ar_desc": "اتساع ظاهر في حجم ظل القلب مقارنة بعرض القفص الصدري في صورة الأشعة.",
    },
    "Nodule": {
        "ar_name": "عقدة رئوية (Nodule)",
        "ar_desc": "بقعة أو كثافة دائرية صغيرة نسبياً داخل الرئة تتطلب تقييماً إشعاعياً دقيقاً.",
    },
    "Mass": {
        "ar_name": "كتلة رئوية (Mass)",
        "ar_desc": "كثافة موضعية أكبر حجماً من العقدة في أنسجة الرئة وتستدعي مراجعة طبية متخصصة.",
    },
    "Hernia": {
        "ar_name": "فتق حجابي (Hernia)",
        "ar_desc": "مؤشر على احتمال بروز جزء من أعضاء البطن عبر الحجاب الحاجز إلى تجويف الصدر.",
    },
    "Lung Lesion": {
        "ar_name": "آفة رئوية (Lung Lesion)",
        "ar_desc": "منطقة غير طبيعية محددة في أنسجة الرئة قد تشمل عقيدات أو تغيرات موضعية أخرى.",
    },
    "Fracture": {
        "ar_name": "كسر عظمي (Fracture)",
        "ar_desc": "مؤشر أولي على احتمال وجود كسر أو تغير في عظام القفص الصدري مثل الأضلاع أو الترقوة.",
    },
    "Lung Opacity": {
        "ar_name": "عتامة رئوية (Lung Opacity)",
        "ar_desc": "منطقة تبدو أكثر بياضاً/كثافة في صورة الأشعة، وقد ترتبط بعدة أسباب منها الالتهاب أو السوائل.",
    },
    "Enlarged Cardiomediastinum": {
        "ar_name": "توسّع المنصف القلبي (Enlarged Cardiomediastinum)",
        "ar_desc": "اتساع في المنطقة الوسطى من الصدر المحيطة بالقلب والأوعية الدموية الكبرى.",
    },
}

LIMITATIONS_AR = (
    "تُنتج مكتبة TorchXRayVision (المخصّصة للأبحاث وتطوير البرمجيات) درجات فحص أولي مستقلة لكل مؤشر، "
    "وليست احتمالات تشخيصية معايرة أو تشخيصاً طبياً نهائياً. لا يغني هذا الفحص عن التقييم السريري أو قراءة طبيب الأشعة."
)

RECOMMENDATION_AR = (
    "يُوصى بعرض صورة الأشعة الأصلية وهذه النتائج الأولية على طبيب مختص أو أخصائي أشعة لتأكيد القراءة وربطها بالأعراض والتاريخ المرضي."
)


def classify_score_band(score: float) -> tuple[str, str]:
    """Return (band_key, band_ar_label) as UI interpretation aids, not clinical thresholds."""
    if score >= 0.50:
        return "elevated", "درجة فحص أولي مرتفعة (أداة مساعدة للعرض فقط)"
    if score >= 0.25:
        return "moderate", "درجة فحص أولي متوسطة (أداة مساعدة للعرض فقط)"
    return "low", "درجة فحص أولي منخفضة (أداة مساعدة للعرض فقط)"


def build_pathology_items(raw_scores: dict[str, float]) -> list[dict[str, Any]]:
    """Convert raw pathology scores into sorted deterministic Arabic items."""
    items: list[dict[str, Any]] = []
    for key, score in raw_scores.items():
        info = PATHOLOGY_INFO.get(
            key,
            {
                "ar_name": key,
                "ar_desc": "مؤشر فحص أولي صادر عن نموذج الأشعة السينية.",
            },
        )
        band_key, band_label = classify_score_band(score)
        items.append(
            {
                "key": key,
                "arabic_name": info["ar_name"],
                "score": round(float(score), 4),
                "band": band_key,
                "band_label": band_label,
                "arabic_description": info["ar_desc"],
                "pneumonia_related": key in PNEUMONIA_RELATED_KEYS,
            }
        )

    items.sort(key=lambda item: item["score"], reverse=True)
    return items


def build_arabic_explanation(pathology_items: list[dict[str, Any]]) -> dict[str, Any]:
    """Build deterministic Arabic summary, pneumonia-related highlights, limitations, and recommendation."""
    pneumonia_signals = [
        item for item in pathology_items if item["pneumonia_related"]
    ]
    elevated_items = [item for item in pathology_items if item["score"] >= 0.50]
    moderate_items = [
        item for item in pathology_items if 0.25 <= item["score"] < 0.50
    ]

    pneumonia_elevated = [
        item["arabic_name"]
        for item in pneumonia_signals
        if item["score"] >= 0.50
    ]

    if pneumonia_elevated:
        joined = "، ".join(pneumonia_elevated)
        summary = (
            f"أظهر الفحص الأولي ارتفاعاً في بعض المؤشرات المرتبطة بالالتهاب الرئوي ({joined}). "
            "هذه الدرجات أولية ولا تؤكد وجود التهاب رئوي، ويجب مراجعتها من قِبل الطبيب."
        )
    elif elevated_items:
        top = elevated_items[0]
        summary = (
            f"سجّل الفحص الأولي أعلى درجة في مؤشر {top['arabic_name']} "
            f"(درجة فحص أولي: {round(top['score'] * 100)}%). "
            "هذه النتيجة استرشادية فقط ولا تمثل تشخيصاً نهائياً."
        )
    elif moderate_items:
        top = moderate_items[0]
        summary = (
            f"أظهرت النتائج درجات فحص أولي منخفضة إلى متوسطة، أعلاها في {top['arabic_name']}. "
            "تبقى مراجعة الطبيب المختص ضرورية لتقييم الصورة بدقة."
        )
    else:
        summary = (
            "جميع درجات الفحص الأولي الصادرة عن النموذج منخفضة. "
            "لا ينفي ذلك الحاجة إلى مراجعة الطبيب المختص عند وجود أي أعراض."
        )

    return {
        "summary": summary,
        "pneumonia_related_scores": pneumonia_signals,
        "limitations": LIMITATIONS_AR,
        "recommendation": RECOMMENDATION_AR,
    }
