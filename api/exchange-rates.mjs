const source = "https://www.cbr.ru/scripts/XML_daily.asp";
const currencies = ["USD", "EUR"];

function rublesPerCurrency(xml) {
  const rates = {};
  for (const [entry] of xml.matchAll(/<Valute\b[^>]*>[\s\S]*?<\/Valute>/g)) {
    const code = entry.match(/<CharCode>([^<]+)<\/CharCode>/)?.[1]?.trim();
    if (!currencies.includes(code)) continue;
    const nominal = Number(entry.match(/<Nominal>([^<]+)<\/Nominal>/)?.[1]);
    const value = Number(entry.match(/<Value>([^<]+)<\/Value>/)?.[1]?.replace(",", "."));
    const rate = value / nominal;
    if (Number.isFinite(rate) && rate > 0) rates[code] = rate;
  }
  if (!currencies.every(code => rates[code])) throw new Error("Missing CBR exchange rates");
  return rates;
}

export async function GET() {
  try {
    const response = await fetch(source, { signal: AbortSignal.timeout(6000) });
    if (!response.ok) throw new Error(`CBR HTTP ${response.status}`);

    return Response.json({ rub_per_unit: rublesPerCurrency(await response.text()) }, {
      headers: { "Cache-Control": "public, max-age=900, s-maxage=3600, stale-while-revalidate=3600" },
    });
  } catch (error) {
    console.warn("Exchange rates unavailable:", error.message);
    return Response.json({ error: "EXCHANGE_RATES_UNAVAILABLE" }, { status: 503 });
  }
}
