'use client';

import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { PageHeader } from '@/components/layout/PageHeader';
import { Plus } from 'lucide-react';
import { IdeasSelector } from '@/components/chat/IdeasSelector';
import { IdeaContent } from '@/types';
import { useRouter } from 'next/navigation';

export default function IdeasPage() {
  const router = useRouter();
  const [ideas, setIdeas] = useState<IdeaContent[]>([]);
  const [selectedIdeas, setSelectedIdeas] = useState<string[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [pendingBatchObjects, setPendingBatchObjects] = useState<IdeaContent[] | null>(null);

  useEffect(() => {
    fetchIdeas();
  }, []);

  const fetchIdeas = async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/ideas');
      const data = await res.json();
      if (data.ideas) {
        setIdeas(
          data.ideas.map((i: any) => ({
            id: i.id || i.title,
            title: i.title,
            description: i.description,
            platform: i.platform,
            hook: i.content?.hook || i.description || '',
            angle: i.content?.angle || '',
            keyPoints: Array.isArray(i.content?.keyPoints) ? i.content.keyPoints : [],
            suggestedFormat: i.content?.suggestedFormat || (i.platform === 'PINTEREST' ? 'pin' : 'carousel'),
            hashtags: Array.isArray(i.content?.hashtags) ? i.content.hashtags : ['#tech'],
            cta: i.content?.cta || '',
            targetAudience: i.content?.targetAudience || '',
            creativeDirection: i.content?.creativeDirection,
            createdAt: i.createdAt,
            sessionId: i.sessionId,
            sessionTitle: i.sessionTitle || i.session?.title,
            postStatus: i.postStatus,
            isPublished: Boolean(i.isPublished),
            isScheduled: Boolean(i.isScheduled),
            hasDraft: Boolean(i.hasDraft),
          }))
        );
      }
    } catch (error) {
      console.error('Failed to fetch ideas:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSelectionChange = (ids: string[]) => {
    setSelectedIdeas(ids);
  };

  const executeGenerateDrafts = async (selectedObjects: IdeaContent[]) => {
    setIsGenerating(true);
    try {
      const res = await fetch('/api/drafts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ideaTitles: selectedObjects.map((i) => i.title),
          ideas: selectedObjects,
        }),
      });
      if (res.ok) {
        router.push('/drafts');
      } else {
        const errData = await res.json().catch(() => ({}));
        if (errData?.code === 'CLOUDINARY_REQUIRED' && typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('regardless:cloudinary-required', {
              detail: { message: errData.error },
            })
          );
        }
      }
    } catch (error) {
      console.error('Failed to generate drafts:', error);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleGenerateDrafts = async () => {
    if (selectedIdeas.length === 0) return;

    const selectedObjects = ideas.filter(
      (i) => selectedIdeas.includes(i.id) || selectedIdeas.includes(i.title)
    );

    if (selectedObjects.length > 3) {
      setPendingBatchObjects(selectedObjects);
      return;
    }

    await executeGenerateDrafts(selectedObjects);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Post ideas"
        description="Review and select ideas to generate drafts"
        actions={
          <Button onClick={() => router.push('/chat')}>
            <Plus className="h-4 w-4 mr-2" />
            New Ideation Session
          </Button>
        }
      />

      {isLoading ? (
        <div
          className="space-y-3 border-2 border-border bg-card p-4 animate-pulse"
          aria-busy="true"
          aria-label="Loading ideas"
        >
          <div className="h-8 w-56 border border-border bg-muted" />
          {[1, 2, 3].map((idx) => (
            <div key={idx} className="h-24 border border-border bg-muted" />
          ))}
        </div>
      ) : (
        <IdeasSelector
          ideas={ideas}
          selectedIds={selectedIdeas}
          onSelectionChange={handleSelectionChange}
          onGenerate={handleGenerateDrafts}
          isGenerating={isGenerating}
        />
      )}

      <ConfirmDialog
        open={Boolean(pendingBatchObjects)}
        onOpenChange={(open) => {
          if (!open) setPendingBatchObjects(null);
        }}
        title="Generate large draft batch?"
        description={`You selected ${pendingBatchObjects?.length || 0} ideas. Generating slides and reels makes paid API calls per asset. Continue?`}
        confirmLabel="Generate drafts"
        isLoading={isGenerating}
        onConfirm={async () => {
          const batch = pendingBatchObjects;
          setPendingBatchObjects(null);
          if (batch) {
            await executeGenerateDrafts(batch);
          }
        }}
      />
    </div>
  );
}