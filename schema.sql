CREATE TABLE `salon_visits` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`workspace` text NOT NULL,
	`reference` text NOT NULL,
	`client` text NOT NULL,
	`contact` text NOT NULL,
	`service` text NOT NULL,
	`price` integer NOT NULL,
	`stylist` text NOT NULL,
	`day` text NOT NULL,
	`start` integer NOT NULL,
	`duration` integer NOT NULL,
	`state` text DEFAULT 'Booked' NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `salon_visits_reference_unique` ON `salon_visits` (`reference`);--> statement-breakpoint
CREATE INDEX `salon_availability` ON `salon_visits` (`workspace`,`day`,`stylist`,`start`);