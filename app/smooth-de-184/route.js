import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';

export async function GET() {
    const htmlPath = path.join(process.cwd(), 'views', 'smooth-de-184.html');
    if (!fs.existsSync(htmlPath)) {
        return new NextResponse('Smooth De 1:84 view template not found', { status: 404 });
    }
    const html = fs.readFileSync(htmlPath, 'utf-8');
    return new NextResponse(html, {
        headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store, no-cache, must-revalidate'
        }
    });
}
