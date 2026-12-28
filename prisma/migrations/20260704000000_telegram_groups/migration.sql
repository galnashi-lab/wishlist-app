-- AlterTable
ALTER TABLE `Wishlist` ADD COLUMN `groupPairing` VARCHAR(191) NULL,
    ADD COLUMN `groupPairingExpires` DATETIME(3) NULL;

-- AlterTable
ALTER TABLE `TelegramChat` ADD COLUMN `groupTitle` VARCHAR(191) NULL,
    MODIFY `ownerId` VARCHAR(191) NULL;

-- AlterTable
ALTER TABLE `TelegramDraft` ADD COLUMN `groupSenderId` VARCHAR(191) NULL;

-- CreateTable
CREATE TABLE `TelegramGroupWishlist` (
    `chatId` VARCHAR(191) NOT NULL,
    `wishlistId` VARCHAR(191) NOT NULL,

    PRIMARY KEY (`chatId`, `wishlistId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE UNIQUE INDEX `Wishlist_groupPairing_key` ON `Wishlist`(`groupPairing`);

-- AddForeignKey
ALTER TABLE `TelegramGroupWishlist` ADD CONSTRAINT `TelegramGroupWishlist_chatId_fkey` FOREIGN KEY (`chatId`) REFERENCES `TelegramChat`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TelegramGroupWishlist` ADD CONSTRAINT `TelegramGroupWishlist_wishlistId_fkey` FOREIGN KEY (`wishlistId`) REFERENCES `Wishlist`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

