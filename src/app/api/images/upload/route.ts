import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import { saveAssetFile } from '@/lib/storage/local-storage';
import { buildCloudinaryRequiredPayload } from '@/lib/storage/cloudinary';
import { hasConnectedCloudStorage } from '@/lib/storage/provider';
import sharp from 'sharp';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
]);
const ALLOWED_IMAGE_FORMATS = new Set(['jpeg', 'png', 'webp', 'gif', 'avif']);

export async function POST(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const hasCloudStorage = await hasConnectedCloudStorage(user.id);
    if (!hasCloudStorage) {
      return NextResponse.json(buildCloudinaryRequiredPayload(), { status: 400 });
    }

    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const rawPostId = formData.get('postId');
    const postId = typeof rawPostId === 'string' && rawPostId.trim() ? rawPostId.trim() : undefined;

    if (!file) {
      return NextResponse.json({ error: 'No image file provided' }, { status: 400 });
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: 'Image file exceeds the 10 MB upload limit.' },
        { status: 413 }
      );
    }

    const mimeLower = (file.type || '').toLowerCase();
    if (mimeLower && !ALLOWED_IMAGE_MIME_TYPES.has(mimeLower)) {
      return NextResponse.json(
        { error: 'Unsupported file type. Upload a JPEG, PNG, WebP, GIF, or AVIF image.' },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    if (buffer.byteLength > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: 'Image file exceeds the 10 MB upload limit.' },
        { status: 413 }
      );
    }

    // Validate actual image headers and enforce pixel limit against decompression bombs
    let metadata;
    try {
      metadata = await sharp(buffer, { limitInputPixels: 40_000_000 }).metadata();
    } catch {
      return NextResponse.json(
        { error: 'Invalid or corrupted image file.' },
        { status: 400 }
      );
    }

    if (!metadata.format || !ALLOWED_IMAGE_FORMATS.has(metadata.format)) {
      return NextResponse.json(
        { error: 'Unsupported image format. Upload a JPEG, PNG, WebP, GIF, or AVIF image.' },
        { status: 400 }
      );
    }

    // Auto-orient EXIF, bound dimensions, and optimize to standard JPEG
    const optimizedBuffer = await sharp(buffer, { limitInputPixels: 40_000_000 })
      .rotate()
      .resize({ width: 2048, height: 2048, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 90, chromaSubsampling: '4:4:4' })
      .toBuffer();

    const fileName = `manual_slide_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.jpg`;
    const stored = await saveAssetFile('uploads', fileName, optimizedBuffer, {
      userId: user.id,
      postId,
      kind: 'image',
      label: file.name || fileName,
      mimeType: 'image/jpeg',
    });

    const dataUrl =
      stored.provider === 'local'
        ? `data:image/jpeg;base64,${optimizedBuffer.toString('base64')}`
        : undefined;

    return NextResponse.json({
      url: stored.publicUrl,
      dataUrl,
      provider: stored.provider || 'local',
      assetId: stored.assetId,
      fileName,
    });
  } catch (error) {
    console.error('Image upload error:', error);
    return NextResponse.json({ error: 'Failed to upload image' }, { status: 500 });
  }
}
