-- AlterTable
ALTER TABLE `Wishlist` ADD COLUMN `chatId` VARCHAR(191) NULL,
    ADD COLUMN `expires` DATETIME(3) NULL,
    ADD COLUMN `pairing` VARCHAR(191) NULL;

-- AlterTable
ALTER TABLE `Item` ADD COLUMN `checkedAt` DATETIME(3) NULL,
    ADD COLUMN `previousPrice` DOUBLE NULL,
    ADD COLUMN `telegramUpdate` VARCHAR(191) NULL;

-- CreateTable
CREATE TABLE `Alert` (
    `id` VARCHAR(191) NOT NULL,
    `itemId` VARCHAR(191) NOT NULL,
    `chatId` VARCHAR(191) NOT NULL,
    `message` TEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE UNIQUE INDEX `Wishlist_chatId_key` ON `Wishlist`(`chatId`);

-- CreateIndex
CREATE UNIQUE INDEX `Wishlist_pairing_key` ON `Wishlist`(`pairing`);

-- CreateIndex
CREATE UNIQUE INDEX `Item_telegramUpdate_key` ON `Item`(`telegramUpdate`);

-- AddForeignKey
ALTER TABLE `Alert` ADD CONSTRAINT `Alert_itemId_fkey` FOREIGN KEY (`itemId`) REFERENCES `Item`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

