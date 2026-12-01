'use client';

import { GraduationCap, Layers, Tags } from 'lucide-react';
import {
  useCreateMajor,
  useDeleteMajor,
  useMajors,
  useUpdateMajor,
} from '@/lib/api/majors';
import {
  useCreateProjectType,
  useCreateTopicCategory,
  useDeleteProjectType,
  useDeleteTopicCategory,
  useProjectTypeDetails,
  useTopicCategoryDetails,
  useUpdateProjectType,
  useUpdateTopicCategory,
} from '@/lib/api/master-data';
import { useRequireRole } from '@/lib/auth/use-require-role';
import { CatalogueManager } from '@/components/admin/catalogue-manager';

export default function CataloguesPage() {
  const allowed = useRequireRole('ADMIN');

  const majors = useMajors();
  const createMajor = useCreateMajor();
  const updateMajor = useUpdateMajor();
  const deleteMajor = useDeleteMajor();

  const types = useProjectTypeDetails();
  const createType = useCreateProjectType();
  const updateType = useUpdateProjectType();
  const deleteType = useDeleteProjectType();

  const categories = useTopicCategoryDetails();
  const createCategory = useCreateTopicCategory();
  const updateCategory = useUpdateTopicCategory();
  const deleteCategory = useDeleteTopicCategory();

  if (!allowed) return null;

  return (
    <div className="space-y-8">
      {/*
        Side by side from `xl` rather than `lg`: each block carries a four-column
        table, and squeezed into half of a laptop screen the names start wrapping —
        at which point two columns cost more reading than the empty space they
        saved.
      */}
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <CatalogueManager
          icon={GraduationCap}
          title="Chuyên ngành"
          noun="chuyên ngành"
          codeHint="Mã đối chiếu khi nhập danh sách (VD: CNTT, KTPM)."
          items={majors.data}
          isPending={majors.isPending}
          error={majors.error}
          usage={(major) => ({
            count: major._count.students,
            label: `${major._count.students} sinh viên`,
          })}
          onCreate={(input) => createMajor.mutateAsync(input)}
          onUpdate={(input) => updateMajor.mutateAsync(input)}
          onDelete={(id) => deleteMajor.mutateAsync(id)}
        />

        <CatalogueManager
          icon={Layers}
          title="Loại đồ án"
          noun="loại đồ án"
          codeHint="Mã viết tắt trong hệ thống (VD: DACS, DATN)."
          items={types.data}
          isPending={types.isPending}
          error={types.error}
          usage={(type) => {
            const rounds = type._count.rounds;
            const proposals = type._count.topicProposals;

            return {
              count: rounds + proposals,
              label: [
                rounds > 0 && `${rounds} đợt`,
                proposals > 0 && `${proposals} đề xuất`,
              ]
                .filter(Boolean)
                .join(' · '),
            };
          }}
          onCreate={(input) => createType.mutateAsync(input)}
          onUpdate={(input) => updateType.mutateAsync(input)}
          onDelete={(id) => deleteType.mutateAsync(id)}
        />
      </div>

      <CatalogueManager
        icon={Tags}
        title="Loại đề tài"
        noun="loại đề tài"
        codeHint="Mã phân loại lĩnh vực đề tài (VD: AI_DATA, SMART_AGRI, NET_SEC)."
        items={categories.data}
        isPending={categories.isPending}
        error={categories.error}
        usage={(category) => {
          const topics = category._count.topics;
          const proposals = category._count.topicProposals;

          return {
            count: topics + proposals,
            label: [
              topics > 0 && `${topics} đề tài`,
              proposals > 0 && `${proposals} đề xuất`,
            ]
              .filter(Boolean)
              .join(' · '),
          };
        }}
        onCreate={(input) => createCategory.mutateAsync(input)}
        onUpdate={(input) => updateCategory.mutateAsync(input)}
        onDelete={(id) => deleteCategory.mutateAsync(id)}
      />
    </div>
  );
}
