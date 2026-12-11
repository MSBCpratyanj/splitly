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


def parent_of(category: str) -> str:
    return category.split("/", 1)[0]


def label_of(category: str) -> str:
    parent, _, child = category.partition("/")
    plabel, children = CATEGORY_TREE.get(parent, ("Other", {}))
    return children.get(child, plabel) if child else plabel
