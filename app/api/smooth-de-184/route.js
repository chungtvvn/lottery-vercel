import { NextResponse } from 'next/server';
import { getSmoothDe184Report } from '@/lib/services/smoothDe184Service';

export const dynamic = 'force-dynamic';
export const revalidate = 60;

export async function GET(request) {
    try {
        const { searchParams } = new URL(request.url);
        const force = searchParams.get('refresh') === 'true' || searchParams.get('refresh') === '1';
        const report = await getSmoothDe184Report({ force });
        return NextResponse.json(report, {
            headers: {
                'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
                'CDN-Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
                'Vercel-CDN-Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300'
            }
        });
    } catch (error) {
        console.error('[API /api/smooth-de-184] Error:', error);
        return NextResponse.json(
            { success: false, error: error.message || 'Lỗi xử lý báo cáo Đề 3 Trục Lợi Nhuận Đều 1:84' },
            { status: 500 }
        );
    }
}
