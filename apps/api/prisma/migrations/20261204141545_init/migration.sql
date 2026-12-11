-- CreateEnum
CREATE TYPE "member_role" AS ENUM ('OWNER');

-- CreateEnum
CREATE TYPE "account_kind" AS ENUM ('CHECKING', 'SAVINGS', 'INVESTMENT');

-- CreateEnum
CREATE TYPE "category_kind" AS ENUM ('INCOME', 'EXPENSE');

-- CreateEnum
CREATE TYPE "operation_type" AS ENUM ('TRANSACTION', 'TRANSFER', 'OPENING', 'ADJUSTMENT');

-- CreateTable
CREATE TABLE "user" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspace" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "base_currency" CHAR(3) NOT NULL DEFAULT 'EUR',
    "timezone" TEXT NOT NULL DEFAULT 'Europe/Paris',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "workspace_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "membership" (
    "workspace_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "member_role" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "membership_pkey" PRIMARY KEY ("workspace_id","user_id")
);

-- CreateTable
CREATE TABLE "account" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "account_kind" NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "tracking_start_date" DATE NOT NULL,
    "archived_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "category" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "category_kind" NOT NULL,
    "archived_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "operation" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "type" "operation_type" NOT NULL,
    "label" TEXT,
    "note" TEXT,
    "is_fixed" BOOLEAN NOT NULL DEFAULT false,
    "checkpoint_id" UUID,
    "voided_at" TIMESTAMPTZ(3),
    "voided_by" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_by" UUID NOT NULL,

    CONSTRAINT "operation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "entry" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "operation_id" UUID NOT NULL,
    "operation_type" "operation_type" NOT NULL,
    "account_id" UUID NOT NULL,
    "account_kind" "account_kind" NOT NULL,
    "date" DATE NOT NULL,
    "amount" DECIMAL(19,4) NOT NULL,

    CONSTRAINT "entry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "line" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "operation_id" UUID NOT NULL,
    "operation_type" "operation_type" NOT NULL,
    "category_id" UUID NOT NULL,
    "amount" DECIMAL(19,4) NOT NULL,
    "note" TEXT,
    "position" INTEGER NOT NULL,
    "refund_of_line_id" UUID,

    CONSTRAINT "line_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "checkpoint" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "declared_balance" DECIMAL(19,4) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,

    CONSTRAINT "checkpoint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_event" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "actor_user_id" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" UUID NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "request_id" TEXT,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idempotency_key" (
    "workspace_id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "request_hash" TEXT NOT NULL,
    "response_status" INTEGER NOT NULL,
    "response_body" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "idempotency_key_pkey" PRIMARY KEY ("workspace_id","key")
);

-- CreateIndex
CREATE INDEX "membership_user_id_idx" ON "membership"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "account_workspace_id_id_key" ON "account"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "account_workspace_id_id_kind_key" ON "account"("workspace_id", "id", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "category_workspace_id_id_key" ON "category"("workspace_id", "id");

-- CreateIndex
CREATE INDEX "operation_workspace_id_created_at_idx" ON "operation"("workspace_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "operation_workspace_id_id_key" ON "operation"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "operation_workspace_id_id_type_key" ON "operation"("workspace_id", "id", "type");

-- CreateIndex
CREATE INDEX "entry_account_id_date_idx" ON "entry"("account_id", "date");

-- CreateIndex
CREATE INDEX "entry_workspace_id_date_idx" ON "entry"("workspace_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "entry_operation_id_account_id_key" ON "entry"("operation_id", "account_id");

-- CreateIndex
CREATE INDEX "line_workspace_id_category_id_idx" ON "line"("workspace_id", "category_id");

-- CreateIndex
CREATE INDEX "line_refund_of_line_id_idx" ON "line"("refund_of_line_id");

-- CreateIndex
CREATE UNIQUE INDEX "line_workspace_id_id_category_id_key" ON "line"("workspace_id", "id", "category_id");

-- CreateIndex
CREATE UNIQUE INDEX "line_operation_id_position_key" ON "line"("operation_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "checkpoint_workspace_id_id_key" ON "checkpoint"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "checkpoint_account_id_date_key" ON "checkpoint"("account_id", "date");

-- CreateIndex
CREATE INDEX "audit_event_workspace_id_entity_type_entity_id_occurred_at_idx" ON "audit_event"("workspace_id", "entity_type", "entity_id", "occurred_at");

-- CreateIndex
CREATE INDEX "idempotency_key_expires_at_idx" ON "idempotency_key"("expires_at");

-- AddForeignKey
ALTER TABLE "membership" ADD CONSTRAINT "membership_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspace"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "membership" ADD CONSTRAINT "membership_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "account" ADD CONSTRAINT "account_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspace"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "category" ADD CONSTRAINT "category_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspace"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "operation" ADD CONSTRAINT "operation_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspace"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "operation" ADD CONSTRAINT "operation_workspace_id_checkpoint_id_fkey" FOREIGN KEY ("workspace_id", "checkpoint_id") REFERENCES "checkpoint"("workspace_id", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "entry" ADD CONSTRAINT "entry_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspace"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "entry" ADD CONSTRAINT "entry_workspace_id_operation_id_operation_type_fkey" FOREIGN KEY ("workspace_id", "operation_id", "operation_type") REFERENCES "operation"("workspace_id", "id", "type") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "entry" ADD CONSTRAINT "entry_workspace_id_account_id_account_kind_fkey" FOREIGN KEY ("workspace_id", "account_id", "account_kind") REFERENCES "account"("workspace_id", "id", "kind") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "line" ADD CONSTRAINT "line_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspace"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "line" ADD CONSTRAINT "line_workspace_id_operation_id_operation_type_fkey" FOREIGN KEY ("workspace_id", "operation_id", "operation_type") REFERENCES "operation"("workspace_id", "id", "type") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "line" ADD CONSTRAINT "line_workspace_id_category_id_fkey" FOREIGN KEY ("workspace_id", "category_id") REFERENCES "category"("workspace_id", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "line" ADD CONSTRAINT "line_workspace_id_refund_of_line_id_category_id_fkey" FOREIGN KEY ("workspace_id", "refund_of_line_id", "category_id") REFERENCES "line"("workspace_id", "id", "category_id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checkpoint" ADD CONSTRAINT "checkpoint_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspace"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "checkpoint" ADD CONSTRAINT "checkpoint_workspace_id_account_id_fkey" FOREIGN KEY ("workspace_id", "account_id") REFERENCES "account"("workspace_id", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_event_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspace"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "idempotency_key" ADD CONSTRAINT "idempotency_key_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspace"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
