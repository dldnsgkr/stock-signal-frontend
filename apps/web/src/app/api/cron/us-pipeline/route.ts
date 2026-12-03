// Vercel Cron → GitHub Actions US 파이프라인을 제시간(UTC 09시대)에 실행한다.
// KR 판(../kr-pipeline)과 같은 이유 — GitHub schedule 이 13~23시간 늦게 도착해 US 런이
// 다음 세션 마감 뒤에 오면서 한 세션을 통째로 건너뛰었다(11-30). 백엔드의 schedule 은 제거됐다.
//
// 시각: UTC 09시대 = 미 동부 새벽 4~5시, 채점 대상은 전날(월~금) 세션 → 화~토 실행.
// UTC 00:00~02:30 엔 Yahoo 가 그날 봉을 빼고 줘서 피한다(12-03 02:14 시작 런은 앞쪽
// 2,400종목이 전날 값으로 채점됐다). 09~12시 UTC 시작 런은 한 달간 전부 정상이었다.
//
// 스케줄: apps/web/vercel.json
import { NextResponse } from 'next/server';
import { dispatch, GitHubError } from '@/server/github';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  // 화~토 UTC 08~12시에만 받는다. 미 장중(14:30~21:00 UTC)이나 마감 직후에 실행되면
  // 엉뚱한 세션을 채점하므로, 정해진 시간대 밖의 호출은 아무 일도 하지 않는다.
  const now = new Date();
  const day = now.getUTCDay();
  const hour = now.getUTCHours();
  if (day < 2 || hour < 8 || hour >= 13) {
    return NextResponse.json({ dispatched: false, reason: 'UTC 화~토 08~13시 외' });
  }

  try {
    await dispatch('pipeline.yml', { market: 'US', job: 'run-pipeline', skip_if_recent: 'true' });
  } catch (e) {
    const status = e instanceof GitHubError ? e.status : 500;
    console.error('[cron/us-pipeline] dispatch 실패', status, e instanceof Error ? e.message : e);
    return NextResponse.json({ dispatched: false, error: `GitHub dispatch 실패 (${status})` }, { status: 502 });
  }
  return NextResponse.json({ dispatched: true, market: 'US', at: now.toISOString() });
}
