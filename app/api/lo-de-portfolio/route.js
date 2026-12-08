import { NextResponse } from 'next/server';
import loDePortfolioService from '../../../lib/services/loDePortfolioService';

export const dynamic = 'force-dynamic';

export async function GET(request) {
    try {
        const { searchParams } = new URL(request.url);
        const force = searchParams.get('force') === '1';
        const report = await loDePortfolioService.getLoDePortfolioReport({ force });
        return NextResponse.json(report, {
            status: 200,
            headers: { 'Cache-Control': 'no-store' }
        });
    } catch (error) {
        console.error('[API /api/lo-de-portfolio] Error:', error);
        return NextResponse.json(
            { success: false, error: error.message || 'Lỗi tính toán danh mục Lô–Đề.' },
            { status: 500 }
        );
    }
}
