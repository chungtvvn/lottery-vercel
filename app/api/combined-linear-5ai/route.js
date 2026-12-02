import { NextResponse } from 'next/server';
import { getCombinedLinear5AiReport } from '@/lib/services/combinedLinear5AiService';

export const dynamic = 'force-dynamic';
export const revalidate = 60;

export async function GET(request) {
    try {
        const { searchParams } = new URL(request.url);
        const force = searchParams.get('refresh') === 'true' || searchParams.get('refresh') === '1';
        const report = await getCombinedLinear5AiReport({ force });
        return NextResponse.json(report, {
            headers: {
                'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
                'CDN-Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
                'Vercel-CDN-Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300'
            }
        });
    } catch (error) {
        console.error('[API /api/combined-linear-5ai] Error:', error);
        return NextResponse.json(
            { success: false, error: error.message || 'Lỗi xử lý Combined Linear + 5AI' },
            { status: 500 }
        );
    }
}
