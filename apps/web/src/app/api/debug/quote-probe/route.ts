// ⚠️ 임시 실험용(2026-12-05) — 모의투자 게임의 '조회 시점 시세' 가 Vercel 에서 가능한지 본다.
// 고정된 종목 몇 개의 현재가를 Yahoo 에서 가져와 응답 시간·마지막 체결 시각(=지연)을 돌려준다.
// 입력을 받지 않고 비밀값도 없다. 실험이 끝나면 지운다.
// 2026-12-08: KR 은 Yahoo 가 20분 늦어(12-07 실측) 네이버 시세도 같이 본다 — Vercel(미국 리전)에서 열리는지, 정규장에 몇 초 늦는지.
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const SYMBOLS = ['005930.KS', '035720.KS', '247540.KQ', 'AAPL', 'NVDA', 'SOFI'];

async function probe(symbol: string) {
  const started = Date.now();
  try {
    const res = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=1m&range=1d`,
      { headers: { 'User-Agent': 'Mozilla/5.0' }, cache: 'no-store', signal: AbortSignal.timeout(8000) },
    );
    const ms = Date.now() - started;
    if (!res.ok) return { symbol, ok: false, status: res.status, ms };
    const meta = (await res.json())?.chart?.result?.[0]?.meta;
    const tradeAt = meta?.regularMarketTime ? new Date(meta.regularMarketTime * 1000) : null;
    return {
      symbol, ok: true, status: res.status, ms,
      price: meta?.regularMarketPrice ?? null,
      currency: meta?.currency ?? null,
      lastTradeAt: tradeAt?.toISOString() ?? null,
      // 장중이면 이 값이 곧 시세 지연(초). 장이 닫혀 있으면 마감 이후 경과 시간일 뿐이다.
      ageSec: tradeAt ? Math.round((Date.now() - tradeAt.getTime()) / 1000) : null,
    };
  } catch (e) {
    return { symbol, ok: false, status: 0, ms: Date.now() - started, error: e instanceof Error ? e.name : 'error' };
  }
}

// 네이버 모바일 증권(비공식). closePrice 는 정규장 중에는 거래소 현재가, 마감 뒤에는 대체거래소(NXT) 가격이 섞인다.
const NAVER_CODES = ['005930', '035720', '247540'];
const won = (v: unknown) => (typeof v === 'string' && /^[0-9,]+$/.test(v) ? Number(v.replace(/,/g, '')) : null);

async function naver(code: string) {
  const started = Date.now();
  try {
    const res = await fetch(`https://m.stock.naver.com/api/stock/${code}/basic`, {
      headers: { 'User-Agent': 'Mozilla/5.0' }, cache: 'no-store', signal: AbortSignal.timeout(8000),
    });
    const ms = Date.now() - started;
    if (!res.ok) return { code, ok: false, status: res.status, ms };
    const j = await res.json();
    const tradeAt = typeof j?.localTradedAt === 'string' ? new Date(j.localTradedAt) : null;
    const valid = tradeAt && !Number.isNaN(tradeAt.getTime());
    return {
      code, ok: true, status: res.status, ms,
      price: won(j?.closePrice),
      nxtPrice: won(j?.overMarketPriceInfo?.overPrice),
      marketStatus: j?.marketStatus ?? null,
      lastTradeAt: valid ? tradeAt.toISOString() : null,
      ageSec: valid ? Math.round((Date.now() - tradeAt.getTime()) / 1000) : null,
    };
  } catch (e) {
    return { code, ok: false, status: 0, ms: Date.now() - started, error: e instanceof Error ? e.name : 'error' };
  }
}

export async function GET() {
  const started = Date.now();
  const [quotes, naverQuotes] = await Promise.all([Promise.all(SYMBOLS.map(probe)), Promise.all(NAVER_CODES.map(naver))]);
  return NextResponse.json({
    at: new Date().toISOString(),
    region: process.env.VERCEL_REGION ?? null,
    totalMs: Date.now() - started,
    quotes,
    naver: naverQuotes,
  });
}
