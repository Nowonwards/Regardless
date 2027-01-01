import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  InstagramPreviewCard,
  splitCaptionAndUniqueHashtags,
} from '@/components/drafts/preview/InstagramPreviewCard';
import { ScheduleModal } from '@/components/drafts/ScheduleModal';

jest.mock('next/image', () => ({
  __esModule: true,
  default: ({ alt, src }: { alt: string; src: string }) => <img alt={alt} src={src} />,
}));

describe('InstagramPreviewCard & hashtag deduplication', () => {
  it('strips trailing duplicate hashtag lines already in the hashtags array', () => {
    const result = splitCaptionAndUniqueHashtags(
      'Great breakdown of carousels.\n\n#Carousel #Workflow #Creator',
      ['#carousel', '#workflow', '#creator', '#tips']
    );

    expect(result.displayCaption).toBe('Great breakdown of carousels.');
    expect(result.displayHashtags).toEqual(['#carousel', '#workflow', '#creator', '#tips']);
  });

  it('renders carousel controls below the image and shows each hashtag once', () => {
    const onSelectSlide = jest.fn();
    render(
      <InstagramPreviewCard
        title="2Slides Workflow"
        slides={[
          { id: 's1', order: 1, type: 'mixed', headline: 'Slide 1', imageUrl: 'https://example.com/1.png' },
          { id: 's2', order: 2, type: 'mixed', headline: 'Slide 2', imageUrl: 'https://example.com/2.png' },
        ]}
        activeSlide={0}
        onSelectSlide={onSelectSlide}
        altTexts={['Slide 1', 'Slide 2']}
        caption={'Hook intro.\n\n#Alpha #Beta'}
        hashtags={['#Alpha', '#Beta']}
        isSingleImage={false}
        isGenerating={false}
        imageLoading={{}}
        generatingSlideId={null}
        onImageLoad={jest.fn()}
        onImageError={jest.fn()}
        onRenderSlide={jest.fn()}
      />
    );

    expect(screen.getAllByText('#Alpha')).toHaveLength(1);
    expect(screen.getAllByText('#Beta')).toHaveLength(1);
    expect(screen.getByText('1/2')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Next slide' }));
    expect(onSelectSlide).toHaveBeenCalledWith(1);
  });
});

describe('ScheduleModal', () => {
  it('applies quick presets, closes on Escape, and confirms a future date', () => {
    const onConfirm = jest.fn();
    const onClose = jest.fn();

    render(
      <ScheduleModal
        open={true}
        onClose={onClose}
        onConfirm={onConfirm}
        platform="INSTAGRAM"
        postTitle="2Slides Workflow"
      />
    );

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Ready')).toBeInTheDocument();

    // Select a quick preset and confirm
    fireEvent.click(screen.getByRole('button', { name: /In 1 hour/i }));
    fireEvent.click(screen.getByRole('button', { name: /Confirm Schedule/i }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
    const chosenDate = onConfirm.mock.calls[0][0] as Date;
    expect(chosenDate.getTime()).toBeGreaterThan(Date.now());
    expect(onClose).toHaveBeenCalledTimes(1);

    // Escape closes modal
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
