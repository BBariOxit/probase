'use client';

import { Loader2, Shuffle } from 'lucide-react';
import { toast } from 'sonner';
import { ApiError } from '@/lib/api/client';
import {
  useAutoAllocationPreview,
  useBatchPlaceStudents,
} from '@/lib/api/allocation';
import type { AllocationDesk } from '@/lib/api/types';
import { Button } from '@/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';

export function AutoAllocationDialog({
  roundId,
  desk,
  onCommitted,
}: {
  roundId: number;
  desk: AllocationDesk;
  onCommitted: () => void;
}) {
  const previewMutation = useAutoAllocationPreview();
  const batchPlace = useBatchPlaceStudents();

  if (desk.students.length === 0) return null;

  const busy = previewMutation.isPending || batchPlace.isPending;

  async function handleAutoAllocate() {
    if (busy || !desk.canPlace || desk.topics.length === 0) return;

    try {
      const preview = await previewMutation.mutateAsync({
        roundId,
        strategy: 'FILL_EXISTING',
        allowCrossMajor: false,
      });

      if (preview.matched.length === 0) {
        toast.info(
          'Không có sinh viên nào khớp chuyên ngành với các đề tài còn chỗ.',
        );
        return;
      }

      await batchPlace.mutateAsync({
        roundId,
        placements: preview.matched.map((item) => ({
          studentId: item.student.id,
          topicId: item.topic.id,
        })),
      });

      onCommitted();
      toast.success(
        preview.unmatched.length > 0
          ? `Đã tự động xếp ${preview.matched.length} sinh viên (còn ${preview.unmatched.length} sinh viên chưa có đề tài phù hợp).`
          : `Đã tự động xếp ${preview.matched.length} sinh viên.`,
      );
    } catch (err) {
      toast.error(
        err instanceof ApiError
          ? err.message
          : 'Không thể phân bổ tự động.',
      );
    }
  }

  const button = (
    <Button
      type="button"
      variant="default"
      className="h-9.5 px-4 bg-primary text-white hover:bg-primary/90 font-semibold shadow-xs gap-2 cursor-pointer disabled:opacity-50"
      disabled={!desk.canPlace || desk.topics.length === 0 || busy}
      onClick={handleAutoAllocate}
    >
      {busy ? (
        <Loader2 className="size-4 animate-spin" />
      ) : (
        <Shuffle className="size-4" />
      )}
      <span>{busy ? 'Đang phân bổ...' : 'Phân bổ tự động'}</span>
    </Button>
  );

  if (desk.blockedReason) {
    return (
      <TooltipProvider delay={200}>
        <Tooltip>
          <TooltipTrigger render={<span className="inline-flex shrink-0" />}>
            {button}
          </TooltipTrigger>
          <TooltipContent side="bottom" align="end" className="max-w-xs text-xs">
            {desk.blockedReason}
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }

  return button;
}
