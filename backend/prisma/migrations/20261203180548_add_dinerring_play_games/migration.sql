-- CreateEnum
CREATE TYPE "GameType" AS ENUM ('TABLE_BATTLE', 'TABLE_VIBES', 'CONNECT_FOUR');

-- CreateEnum
CREATE TYPE "GameRoomStatus" AS ENUM ('LOBBY', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "GameParticipantRole" AS ENUM ('PLAYER', 'SPECTATOR');

-- CreateEnum
CREATE TYPE "GameParticipantStatus" AS ENUM ('JOINED', 'LEFT');

-- CreateEnum
CREATE TYPE "GameActionType" AS ENUM ('ANSWER', 'VOTE', 'DROP_DISC');

-- CreateTable
CREATE TABLE "game_questions" (
    "id" UUID NOT NULL,
    "game_type" "GameType" NOT NULL,
    "category" VARCHAR(64) NOT NULL,
    "prompt" TEXT NOT NULL,
    "options" JSONB,
    "correct_index" INTEGER,
    "difficulty" VARCHAR(20) NOT NULL DEFAULT 'MEDIUM',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "game_questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "game_sessions" (
    "id" UUID NOT NULL,
    "restaurant_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "table_id" UUID NOT NULL,
    "visit_id" UUID NOT NULL,
    "game_type" "GameType" NOT NULL,
    "status" "GameRoomStatus" NOT NULL DEFAULT 'LOBBY',
    "host_session_id" UUID NOT NULL,
    "config" JSONB NOT NULL,
    "current_state" JSONB NOT NULL,
    "winner_participant_id" UUID,
    "rematch_from_id" UUID,
    "idempotency_key" VARCHAR(128),
    "started_at" TIMESTAMP(3),
    "ended_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "game_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "game_participants" (
    "id" UUID NOT NULL,
    "game_session_id" UUID NOT NULL,
    "guest_session_id" UUID NOT NULL,
    "display_name" VARCHAR(40) NOT NULL,
    "role" "GameParticipantRole" NOT NULL DEFAULT 'PLAYER',
    "seat_order" INTEGER NOT NULL,
    "score" INTEGER NOT NULL DEFAULT 0,
    "is_ready" BOOLEAN NOT NULL DEFAULT false,
    "status" "GameParticipantStatus" NOT NULL DEFAULT 'JOINED',
    "joined_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "game_participants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "game_rounds" (
    "id" UUID NOT NULL,
    "game_session_id" UUID NOT NULL,
    "round_number" INTEGER NOT NULL,
    "question_id" UUID,
    "prompt_snapshot" JSONB NOT NULL,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ends_at" TIMESTAMP(3) NOT NULL,
    "revealed_at" TIMESTAMP(3),
    "summary" JSONB,

    CONSTRAINT "game_rounds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "game_actions" (
    "id" UUID NOT NULL,
    "game_session_id" UUID NOT NULL,
    "round_id" UUID,
    "participant_id" UUID NOT NULL,
    "action_type" "GameActionType" NOT NULL,
    "payload" JSONB NOT NULL,
    "is_correct" BOOLEAN,
    "points_awarded" INTEGER NOT NULL DEFAULT 0,
    "client_action_id" VARCHAR(128),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "game_actions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "game_questions_game_type_category_is_active_idx" ON "game_questions"("game_type", "category", "is_active");

-- CreateIndex
CREATE INDEX "game_sessions_visit_id_status_idx" ON "game_sessions"("visit_id", "status");

-- CreateIndex
CREATE INDEX "game_sessions_restaurant_id_branch_id_idx" ON "game_sessions"("restaurant_id", "branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "game_sessions_visit_id_idempotency_key_key" ON "game_sessions"("visit_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "game_participants_game_session_id_status_idx" ON "game_participants"("game_session_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "game_participants_game_session_id_guest_session_id_key" ON "game_participants"("game_session_id", "guest_session_id");

-- CreateIndex
CREATE INDEX "game_rounds_game_session_id_idx" ON "game_rounds"("game_session_id");

-- CreateIndex
CREATE UNIQUE INDEX "game_rounds_game_session_id_round_number_key" ON "game_rounds"("game_session_id", "round_number");

-- CreateIndex
CREATE INDEX "game_actions_game_session_id_idx" ON "game_actions"("game_session_id");

-- CreateIndex
CREATE UNIQUE INDEX "game_actions_game_session_id_round_id_participant_id_key" ON "game_actions"("game_session_id", "round_id", "participant_id");

-- CreateIndex
CREATE UNIQUE INDEX "game_actions_game_session_id_client_action_id_key" ON "game_actions"("game_session_id", "client_action_id");

-- AddForeignKey
ALTER TABLE "game_sessions" ADD CONSTRAINT "game_sessions_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_sessions" ADD CONSTRAINT "game_sessions_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_sessions" ADD CONSTRAINT "game_sessions_table_id_fkey" FOREIGN KEY ("table_id") REFERENCES "tables"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_sessions" ADD CONSTRAINT "game_sessions_visit_id_fkey" FOREIGN KEY ("visit_id") REFERENCES "table_visits"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_participants" ADD CONSTRAINT "game_participants_game_session_id_fkey" FOREIGN KEY ("game_session_id") REFERENCES "game_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_participants" ADD CONSTRAINT "game_participants_guest_session_id_fkey" FOREIGN KEY ("guest_session_id") REFERENCES "guest_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_rounds" ADD CONSTRAINT "game_rounds_game_session_id_fkey" FOREIGN KEY ("game_session_id") REFERENCES "game_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_rounds" ADD CONSTRAINT "game_rounds_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "game_questions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_actions" ADD CONSTRAINT "game_actions_game_session_id_fkey" FOREIGN KEY ("game_session_id") REFERENCES "game_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_actions" ADD CONSTRAINT "game_actions_round_id_fkey" FOREIGN KEY ("round_id") REFERENCES "game_rounds"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_actions" ADD CONSTRAINT "game_actions_participant_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "game_participants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
