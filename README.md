# CROSSHAIR — Polymarket 5-Minute Spread Terminal

Live spread monitor and execution desk for Polymarket's BTC & ETH 5-minute
Up/Down markets. Same-candle cross-pair signals (BTC↑+ETH↓ / BTC↓+ETH↑ ≤
trigger), equal-share pair execution, paper & live modes, Chainlink settlement.

## Why live orders depend on *where this app runs*

Polymarket's CLOB evaluates order eligibility against the **IP address that
places the order**. Because Crosshair is a server-side trading agent (it holds
the wallet key in an encrypted vault, watches books, and signs/posts orders),
the placing IP is **this app's server IP** — regardless of where you browse
from. This is by design on Polymarket's side, and the desk respects it:

- The wallet panel runs Polymarket's official geoblock check and displays the
  detected server region.
- LIVE mode cannot be enabled, and no order is signed, while the server region
  is restricted. The check re-runs immediately before every order and fails
  closed if unreachable.
- The app deliberately contains **no proxy or IP-relay mechanism**. Routing
  orders through any other IP (a relay, or a browser that merely forwards
  server-signed orders) would mask the true origin of the operating agent and
  violate Polymarket's geographic restrictions.

## Running from your own region (the legitimate path)

> **Full step-by-step guide with checkpoints: see [DEPLOYMENT.md](./DEPLOYMENT.md)**
> (also rendered in-app at `/deploy`).

If you operate the bot yourself, run it where you are — then the placing IP is
genuinely yours and orders are evaluated against your region.

**Local machine (your home/office IP):**

```bash
# prerequisites: Node.js 22+, PostgreSQL 14+
export DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:5432/app_db"
npm install
npx drizzle-kit push          # create tables
npm run build
npm start                     # http://localhost:3000
```

**Your own server/VPS in a region where Polymarket permits API orders:**

1. Provision the box in your chosen region (check Polymarket's restricted-
   jurisdictions list — see docs.polymarket.com → "Geographic Restrictions").
2. Install Node.js 22+ and PostgreSQL, then run the commands above.
3. Point the process manager of your choice at `npm start` (systemd, pm2, …).
4. Log in (default password `crosshair`), connect your wallet, enable LIVE.

**Environment variables:**

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string (required) |
| `ADMIN_PASSWORD` | Admin login password (default `crosshair`) |
| `SESSION_SECRET` | Session/vault encryption key — set this in production |
| `POLYMARKET_PRIVATE_KEY` | Optional env-based wallet (panel wallet is recommended) |
| `POLYMARKET_FUNDER_ADDRESS` | Optional deposit address for the env key |

Wallet keys connected in the admin panel are stored AES-256-GCM encrypted and
never leave the server.

## What works everywhere

Market discovery, order books, spread signals, alerts, paper trading, and
settlement read public Polymarket APIs and are unaffected by the geoblock.
Only live order placement is region-bound.
