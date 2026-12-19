from searinks.rinks.registry import RINKS


def test_registry_includes_every_rink() -> None:
    # WHEN/THEN: every supported rink is available by name, with Sno-King split by building
    assert set(RINKS) == {"kraken", "kirkland", "renton", "snoqualmie", "ova", "lynnwood"}


def test_registry_keys_match_rink_keys() -> None:
    # WHEN/THEN: each rink is registered under its own key
    assert all(key == rink.key for key, rink in RINKS.items())


def test_registry_codes_are_unique() -> None:
    # WHEN/THEN: no two rinks share a map pin code
    codes = [rink.code for rink in RINKS.values()]
    assert len(codes) == len(set(codes))


def test_registry_coordinates_are_in_the_seattle_area() -> None:
    # WHEN/THEN: every rink sits in a box around greater Seattle, so swapped or mistyped lat/lng stand out
    assert all(47.0 < rink.lat < 48.2 and -122.6 < rink.lng < -121.5 for rink in RINKS.values())


def test_registry_short_names() -> None:
    # WHEN: collecting each rink's compact label
    short_names = {key: rink.short_name for key, rink in RINKS.items()}

    # THEN: independent rinks use their codes and Sno-King buildings keep the brand
    assert short_names == {
        "kraken": "KCI",
        "kirkland": "Sno-King Kirkland",
        "renton": "Sno-King Renton",
        "snoqualmie": "Sno-King Snoqualmie",
        "ova": "OVA",
        "lynnwood": "LIC",
    }


def test_registry_rectimes_rinks_link_to_their_own_sites() -> None:
    # WHEN: collecting the booking page of the rinks that share a RecTimes facility
    booking_urls = {key: RINKS[key].source.booking_url for key in ("ova", "lynnwood")}

    # THEN: each rink points at its own website
    assert booking_urls == {
        "ova": "https://www.olympicviewarena.com/",
        "lynnwood": "https://www.lynnwoodicecenter.com/",
    }


def test_registry_only_kraken_adds_drop_ins_to_the_cart() -> None:
    # WHEN: collecting the rinks whose Book button fills the DaySmart cart
    cart_rinks = {key for key, rink in RINKS.items() if rink.checkout_url}

    # THEN: only Kraken, the one rink it has been tried on
    assert cart_rinks == {"kraken"}
