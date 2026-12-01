-- CreateTable
CREATE TABLE "topic_categories" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "description" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "topic_categories_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "topic_proposals" ADD COLUMN "category_id" INTEGER;

-- AlterTable
ALTER TABLE "topics" ADD COLUMN "category_id" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "topic_categories_code_key" ON "topic_categories"("code");

-- CreateIndex
CREATE INDEX "topic_proposals_category_id_idx" ON "topic_proposals"("category_id");

-- CreateIndex
CREATE INDEX "topics_category_id_idx" ON "topics"("category_id");

-- AddForeignKey
ALTER TABLE "topic_proposals" ADD CONSTRAINT "topic_proposals_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "topic_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "topics" ADD CONSTRAINT "topics_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "topic_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;
