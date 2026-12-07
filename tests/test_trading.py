from decimal import Decimal

from app.tasks.trading import match_limit_orders


def amount(value: str) -> Decimal:
    return Decimal(value).quantize(Decimal("0.000000001"))


def place(client, auth, **overrides):
    payload = {"asset": "BTC", "side": "buy", "order_type": "market", "quantity": "0.1"}
    payload.update(overrides)
    return client.post("/trading/orders", json=payload, headers=auth)


def test_initial_portfolio(client, auth, prices):
    portfolio = client.get("/trading/portfolio", headers=auth).json()
    assert Decimal(portfolio["usd_balance"]) == Decimal("10000")
    assert portfolio["positions"] == []
    assert Decimal(portfolio["equity_usd"]) == Decimal("10000")


def test_market_buy_updates_portfolio_and_notifies(client, auth, prices):
    response = place(client, auth)
    assert response.status_code == 201
    order = response.json()
    assert order["status"] == "filled"
    assert Decimal(order["fill_price"]) == Decimal("50000")

    portfolio = client.get("/trading/portfolio", headers=auth).json()
    assert Decimal(portfolio["usd_balance"]) == Decimal("5000")
    assert amount(portfolio["positions"][0]["amount"]) == amount("0.1")
    assert Decimal(portfolio["equity_usd"]) == Decimal("10000")

    trades = client.get("/trading/trades", headers=auth).json()
    assert len(trades) == 1 and trades[0]["side"] == "buy"

    notifications = client.get("/notifications", headers=auth).json()
    assert [n["kind"] for n in notifications] == ["order_filled"]


def test_market_buy_insufficient_funds(client, auth, prices):
    response = place(client, auth, quantity="1")
    assert response.status_code == 400
    assert "Insufficient USD" in response.json()["detail"]
    assert client.get("/trading/orders", headers=auth).json() == []


def test_sell_requires_holdings(client, auth, prices):
    assert place(client, auth, side="sell").status_code == 400
    place(client, auth)
    prices.prices["BTC"] = Decimal("60000")
    sell = place(client, auth, side="sell", quantity="0.05")
    assert sell.status_code == 201
    portfolio = client.get("/trading/portfolio", headers=auth).json()
    assert Decimal(portfolio["usd_balance"]) == Decimal("8000")
    assert amount(portfolio["positions"][0]["amount"]) == amount("0.05")


def test_limit_order_filled_by_celery_task(client, auth, prices):
    response = place(client, auth, order_type="limit", limit_price="45000")
    assert response.status_code == 201
    assert response.json()["status"] == "open"
    assert match_limit_orders() == 0

    prices.prices["BTC"] = Decimal("44000")
    assert match_limit_orders() == 1
    orders = client.get("/trading/orders?status=filled", headers=auth).json()
    assert len(orders) == 1
    assert Decimal(orders[0]["fill_price"]) == Decimal("44000")
    assert [n["kind"] for n in client.get("/notifications", headers=auth).json()] == [
        "order_filled"
    ]


def test_limit_order_rejected_when_unaffordable(client, auth, prices):
    place(client, auth, order_type="limit", limit_price="60000", quantity="0.5")
    assert match_limit_orders() == 0
    orders = client.get("/trading/orders", headers=auth).json()
    assert orders[0]["status"] == "rejected"
    kinds = [n["kind"] for n in client.get("/notifications", headers=auth).json()]
    assert kinds == ["order_rejected"]


def test_cancel_open_order(client, auth, prices):
    order = place(client, auth, order_type="limit", limit_price="1000").json()
    cancelled = client.delete(f"/trading/orders/{order['id']}", headers=auth)
    assert cancelled.json()["status"] == "cancelled"
    assert client.delete(f"/trading/orders/{order['id']}", headers=auth).status_code == 400
    assert match_limit_orders() == 0


def test_cannot_cancel_foreign_order(client, auth, other_auth, prices):
    order = place(client, auth, order_type="limit", limit_price="1000").json()
    assert client.delete(f"/trading/orders/{order['id']}", headers=other_auth).status_code == 404


def test_order_validation(client, auth, prices):
    assert place(client, auth, order_type="limit").status_code == 422
    assert place(client, auth, limit_price="100").status_code == 422
    assert place(client, auth, quantity="0").status_code == 422
    assert place(client, auth, asset="DOGE").status_code == 422


def test_leaderboard_ranks_by_equity(client, auth, other_auth, prices):
    place(client, auth, quantity="0.1")
    client.get("/trading/portfolio", headers=other_auth)
    prices.prices["BTC"] = Decimal("60000")
    board = client.get("/trading/leaderboard", headers=auth).json()
    assert [row["username"] for row in board] == ["alice", "bob"]
    assert Decimal(board[0]["equity_usd"]) == Decimal("11000")
    assert Decimal(board[0]["return_pct"]) == Decimal("10.00")
    assert board[0]["rank"] == 1


def test_trading_requires_auth(client):
    assert client.get("/trading/portfolio").status_code == 401


def test_health(client):
    assert client.get("/health").json() == {"status": "ok"}


def test_tickers(client, auth, prices):
    tickers = client.get("/trading/tickers", headers=auth).json()
    assert {t["asset"] for t in tickers} == {"BTC", "ETH"}
    btc = client.get("/trading/market/BTC/ticker", headers=auth).json()
    assert Decimal(btc["price"]) == Decimal("50000")
    assert Decimal(btc["change_pct"]) == Decimal("5.26")


def test_candles_ascending_and_limited(client, auth, prices):
    response = client.get("/trading/market/BTC/candles?granularity=300&limit=50", headers=auth)
    assert response.status_code == 200
    candles = response.json()
    assert len(candles) == 50
    times = [c["time"] for c in candles]
    assert times == sorted(times)


def test_candles_reject_unknown_granularity(client, auth, prices):
    assert client.get("/trading/market/BTC/candles?granularity=7", headers=auth).status_code == 422
    assert client.get("/trading/market/DOGE/candles", headers=auth).status_code == 422


def test_order_book_has_spread(client, auth, prices):
    book = client.get("/trading/market/ETH/book?depth=5", headers=auth).json()
    assert len(book["bids"]) == 5 and len(book["asks"]) == 5
    assert Decimal(book["spread"]) == Decimal("2")


def test_market_data_requires_auth(client):
    assert client.get("/trading/tickers").status_code == 401
    assert client.get("/trading/market/BTC/candles").status_code == 401


def test_portfolio_reports_pnl(client, auth, prices):
    place(client, auth, quantity="0.1")
    prices.prices["BTC"] = Decimal("60000")
    portfolio = client.get("/trading/portfolio", headers=auth).json()
    position = portfolio["positions"][0]
    assert Decimal(position["avg_price"]) == Decimal("50000")
    assert Decimal(position["pnl_usd"]) == Decimal("1000")
    assert Decimal(position["pnl_pct"]) == Decimal("20.00")
    assert Decimal(portfolio["pnl_usd"]) == Decimal("1000")
    assert Decimal(portfolio["pnl_pct"]) == Decimal("10.00")


def test_average_cost_after_partial_sell(client, auth, prices):
    place(client, auth, quantity="0.1")
    prices.prices["BTC"] = Decimal("40000")
    place(client, auth, quantity="0.1")
    prices.prices["BTC"] = Decimal("45000")
    place(client, auth, side="sell", quantity="0.05")
    position = client.get("/trading/portfolio", headers=auth).json()["positions"][0]
    assert Decimal(position["avg_price"]) == Decimal("45000")
    assert amount(position["amount"]) == amount("0.15")


def test_spot_prices_for_wallet_valuation(client, auth, prices):
    spot = client.get("/trading/spot", headers=auth).json()
    assert set(spot) == {"BTC", "ETH", "BNB", "LINK", "CAKE"}
    assert Decimal(spot["BNB"]) == Decimal("600")
    assert client.get("/trading/spot").status_code == 401
