-- CreateTable
CREATE TABLE `TelegramChat` (
    `id` VARCHAR(191) NOT NULL,
    `ownerId` VARCHAR(191) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `TelegramDraft` (
    `id` VARCHAR(191) NOT NULL,
    `telegramUpdate` VARCHAR(191) NOT NULL,
    `chatId` VARCHAR(191) NOT NULL,
    `sourceUrl` TEXT NOT NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `savedAt` DATETIME(3) NULL,

    UNIQUE INDEX `TelegramDraft_telegramUpdate_key`(`telegramUpdate`),
    INDEX `TelegramDraft_expiresAt_idx`(`expiresAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `TelegramChat` ADD CONSTRAINT `TelegramChat_ownerId_fkey` FOREIGN KEY (`ownerId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TelegramDraft` ADD CONSTRAINT `TelegramDraft_chatId_fkey` FOREIGN KEY (`chatId`) REFERENCES `TelegramChat`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;


-- Preserve existing chat connections while moving them to the wishlist owner.
INSERT INTO `TelegramChat` (`id`, `ownerId`)
SELECT `chatId`, `ownerId` FROM `Wishlist` WHERE `chatId` IS NOT NULL;
