from dataclasses import dataclass, field

from searinks.disciplines import check_overrides

# DaySmart's member site; it lists a company's drop-in events by day.
ONLINE_URL = "https://apps.daysmartrecreation.com/dash/x/#/online"
# The same site's path-style URLs, which keep their query string for the booking helper.
MEMBER_URL = "https://apps.daysmartrecreation.com/dash/x"


@dataclass(frozen=True)
class DaySmartSource:
    """Where a rink publishes its schedule on DaySmart Recreation.

    Args:
        company: DaySmart tenant slug (the `company` query param).
        sheets: DaySmart resource id to ice sheet name. Events on other
            resources (locker rooms, party rooms) are ignored.
        drop_in_program_types: Program type names this rink uses for sessions
            sold per visit; each tenant names these differently.
        discipline_overrides: Exact event title to discipline ("hockey",
            "figure", "public") for titles the shared keywords miss or get wrong.
        cart_drop_ins: Whether searinks offers Add to cart for drop-ins, handing
            them to the booking helper on DaySmart's checkout page. Only set
            it for tenants where that has been tried.
    """

    company: str
    sheets: dict[int, str]
    drop_in_program_types: frozenset[str]
    discipline_overrides: dict[str, str] = field(default_factory=dict)
    cart_drop_ins: bool = False

    def __post_init__(self) -> None:
        """Reject overrides to unknown disciplines."""
        check_overrides(self.discipline_overrides)

    @property
    def checkout_url(self) -> str | None:
        """The company's checkout page, which shows the cart, when searinks hands sessions to it."""
        return f"{MEMBER_URL}/{self.company}/checkout" if self.cart_drop_ins else None
