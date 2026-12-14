"""Expense categories: a parent with optional subcategories.

Stored on Expense.category as "parent" or "parent/child" (e.g. "food/groceries").
The front end has the same tree in src/categories.ts; keep them in step.
"""

CATEGORY_TREE = {
    "general": ("General", {}),
    "food": ("Food & drink", {
        "dining": "Dining out", "groceries": "Groceries", "takeaway": "Takeaway", "drinks": "Drinks",
    }),
    "transport": ("Transport", {
        "taxi": "Taxi & rides", "fuel": "Fuel", "parking": "Parking & tolls", "public": "Bus, metro & train",
    }),
    "travel": ("Travel", {
        "flights": "Flights", "hotel": "Hotel & stays", "activities": "Activities",
    }),
    "home": ("Home", {
        "rent": "Rent", "household": "Household supplies", "furniture": "Furniture", "maintenance": "Repairs & maintenance",
    }),
    "utilities": ("Utilities", {
        "electricity": "Electricity", "water": "Water", "internet": "Internet", "phone": "Phone", "gas": "Gas",
    }),
    "entertainment": ("Entertainment", {
        "movies": "Movies", "events": "Events & tickets", "games": "Games", "subscriptions": "Subscriptions",
    }),
    "shopping": ("Shopping", {
        "clothes": "Clothes", "electronics": "Electronics", "gifts": "Gifts",
    }),
    "health": ("Health", {"medical": "Medical", "fitness": "Fitness"}),
    "other": ("Other", {}),
}

# Old flat keys that became subcategories.
RENAMED = {"groceries": "food/groceries"}


def category_choices():
    out = []
    for key, (label, children) in CATEGORY_TREE.items():
        out.append((key, label))
        out += [(f"{key}/{ck}", f"{label}: {cl}") for ck, cl in children.items()]
    return out


CUSTOM_PREFIX = "my/"


def is_custom(category: str) -> bool:
    """Someone's own category ("my/<id>"), only used on their personal spends."""
    return category.startswith(CUSTOM_PREFIX)


def custom_labels(user) -> dict:
    """{"my/5": "Pets", ...} for this person's own categories."""
    from .models import UserCategory

    return {f"{CUSTOM_PREFIX}{pk}": name for pk, name in UserCategory.objects.filter(user=user).values_list("pk", "name")}


def owns_custom(user, category: str) -> bool:
    from .models import UserCategory

    pk = category[len(CUSTOM_PREFIX):]
    return pk.isdigit() and UserCategory.objects.filter(user=user, pk=int(pk)).exists()


def parent_of(category: str) -> str:
    # Own categories have no subcategories: each one is its own group in charts and budgets.
    if is_custom(category):
        return category
    return category.split("/", 1)[0]


def bucket(category: str, custom: dict) -> str:
    """Where an expense counts in your charts and budgets. Someone else's own category is "other" for you."""
    if is_custom(category) and category not in custom:
        return "other"
    return parent_of(category)


def main_label(category: str, custom: dict | None = None) -> str:
    """Label for a main category or an own category. Other people's own categories read "Other": their names stay private."""
    if is_custom(category):
        return (custom or {}).get(category, "Other")
    return CATEGORY_TREE.get(category, ("Other", {}))[0]


def label_of(category: str, custom: dict | None = None) -> str:
    if is_custom(category):
        return main_label(category, custom)
    parent, _, child = category.partition("/")
    plabel, children = CATEGORY_TREE.get(parent, ("Other", {}))
    return children.get(child, plabel) if child else plabel
