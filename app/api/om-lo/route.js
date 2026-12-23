import { NextResponse } from 'next/server';
import { getOmLoReport } from '@/lib/services/omLoService';

export const dynamic = 'force-dynamic';
export const revalidate = 60;

export async function GET(request) {
    try {
        const { searchParams } = new URL(request.url);
        const force = searchParams.get('refresh') === 'true' || searchParams.get('refresh') === '1';
        const report = await getOmLoReport({ force });
        return NextResponse.json(report, {
            headers: {
                'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
                'CDN-Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
                'Vercel-CDN-Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300'
            }
        });
    } catch (error) {
        console.error('[API /api/om-lo] Error:', error);
        return NextResponse.json(
            { success: false, error: error.message || 'Lỗi xử lý thống kê Ôm Lô (22 ăn 80)' },
            { status: 500 }
        );
    }
}
