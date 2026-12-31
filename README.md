# Global Migration Stock

An interactive map of where people from every country live, and where every country's migrants come from, 1990 to 2024.

**Live site:** https://purushottammohanty.github.io/global-migration-stock/

## What it does

- **People from / Migrants in:** view any of 233 countries and areas as an origin or as a destination.
- **Eight years:** 1990, 1995, 2000, 2005, 2010, 2015, 2020 and 2024, with playback.
- **Pairs:** click a bubble or table row to see the trend and male/female split for two countries.
- **CSV download:** every pair and year for the selected country.
- **Shareable links:** the address records the view, e.g. `#from/356/2024` for people from India in 2024 (UN country codes).

## Data

United Nations Department of Economic and Social Affairs, Population Division (2024). [International Migrant Stock 2024](https://www.un.org/development/desa/pd/content/international-migrant-stock). Licensed under [CC BY 3.0 IGO](https://creativecommons.org/licenses/by/3.0/igo/).

The site uses Table 1 of [`data/undesa_pd_2024_ims_stock_by_sex_destination_and_origin.xlsx`](data/undesa_pd_2024_ims_stock_by_sex_destination_and_origin.xlsx), the UN's original workbook, unmodified: 9,581 origin–destination pairs. Changes made for the site: regional and income-group subtotals were removed, footnote asterisks were dropped from names, and shares were calculated. This project is not affiliated with or endorsed by the UN.

### Limits

- **Birth or citizenship.** Most destinations count the foreign-born, but some, including the Gulf states, count foreign citizens. The two are not strictly comparable. The site labels each one.
- **Not reported is not zero.** A missing pair means the UN publishes no figure for it.
- **Unspecified origins.** Migrants the UN could not assign to a country are listed separately, and are missing from every origin's total.
- **Stocks, not flows.** Figures are people living in a country at mid-year, not people who moved that year.
- **Estimates.** The UN fills gaps between censuses, so some values repeat between years.

## Run it locally

The site is static and has no build step. It needs a web server because it loads JSON:

```bash
python3 -m http.server 8000 --directory docs
```

Then open http://localhost:8000.

## Rebuild the data

The UN workbook is in `data/`. To regenerate the site's JSON from it:

```bash
pip install openpyxl
python3 scripts/build_data.py data/undesa_pd_2024_ims_stock_by_sex_destination_and_origin.xlsx
```

The script sums every origin, every destination and the world for all eight years, and exits with an error if any total differs from the UN's published one.

## Structure

```
data/                 the UN's original workbook
docs/                 the website, served by GitHub Pages
  index.html, style.css, app.js
  data/               migration.json (generated) and map shapes
  vendor/             D3, topojson-client and the Archivo font, with their licences
scripts/build_data.py converts the UN workbook to migration.json
```

## Credits

Map shapes are from [Natural Earth](https://www.naturalearthdata.com/) via [world-atlas](https://github.com/topojson/world-atlas). The borders and names shown do not imply any opinion on the legal status of a territory. Charts use [D3](https://d3js.org/).
