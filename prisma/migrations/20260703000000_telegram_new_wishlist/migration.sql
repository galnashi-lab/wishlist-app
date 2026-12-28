-- AlterTable
ALTER TABLE `TelegramDraft` ADD COLUMN `namePromptId` INTEGER NULL;

-- CreateIndex
CREATE UNIQUE INDEX `TelegramDraft_chatId_namePromptId_key` ON `TelegramDraft`(`chatId`, `namePromptId`);

