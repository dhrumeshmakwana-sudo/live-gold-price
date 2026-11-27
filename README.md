# Live Gold Price

A simple web app that shows the real, live gold price — no login, no password, just open and see the rate.

## What's inside

- Live gold spot price, refreshed automatically every minute
- Convert into 160+ currencies (INR by default)
- INR defaults to the India price — live spot + 15% import duty, the rate MCX and jewellers quote — with a World spot toggle for the duty-free international price
- Purity options: 24K, 22K, 21K, 18K, 14K
- Price per troy ounce, 10 gram, gram, tola and kilo
- Today's change, day high/low and 52-week range
- Price chart and a purity price table
- Calculator: enter any weight of gold and get its value

## Tech

- React + TypeScript
- Live prices from gold-api.com (spot), Yahoo Finance (history/stats) and ExchangeRate-API (currency rates)

## Note

This project was built as a Muse Space, so it runs on the Muse runtime (it uses the `@hatch/space-sdk` layer). The source is here to view and learn from; running it standalone needs that SDK layer ported to a normal Node/Bun server first.
