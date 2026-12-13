import { NextResponse } from 'next/server';
import { getDeAbcUniversalReport } from '@/lib/services/deAbcUniversalService';

export const dynamic = 'force-dynamic';
export const revalidate = 60;

export async function GET(request) {
    try {
        const { searchParams } = new URL(request.url);
        const group = searchParams.get('group') || 'ALL';
        const force = searchParams.get('refresh') === 'true' || searchParams.get('refresh') === '1';
        const incLedParam = searchParams.get('includeLedger');
        const includeLedger = incLedParam === '1' || incLedParam === 'true'
            ? true
            : (incLedParam === '0' || incLedParam === 'false' ? false : undefined);
        const report = await getDeAbcUniversalReport({ group, force, includeLedger });
        return NextResponse.json(report, {
            headers: {
                'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
                'CDN-Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
                'Vercel-CDN-Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300'
            }
        });
    } catch (error) {
        console.error('[API /api/de-abc-matrix] Error:', error);
        return NextResponse.json(
            { success: false, error: error.message || 'Lỗi tổng hợp ma trận A / A\' / B / C toàn bộ các dạng Đề' },
            { status: 500 }
        );
    }
}
