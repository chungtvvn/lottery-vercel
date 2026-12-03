import { NextResponse } from 'next/server';
import { getDayEdgeModernAiReport } from '@/lib/services/dayEdgeModernAiService';

export const dynamic = 'force-dynamic';
export const revalidate = 60;

export async function GET(request) {
    try {
        const { searchParams } = new URL(request.url);
        const force = searchParams.get('refresh') === 'true' || searchParams.get('refresh') === '1';
        const report = await getDayEdgeModernAiReport({ force });
        return NextResponse.json(report, {
            headers: {
                'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
                'CDN-Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
                'Vercel-CDN-Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300'
            }
        });
    } catch (error) {
        console.error('[API /api/day-edge-radar] Error:', error);
        return NextResponse.json(
            { success: false, error: error.message || 'Lỗi xử lý Day-Edge Radar & Modern AI' },
            { status: 500 }
        );
    }
}
