CREATE TABLE "cast_colors" (
	"library_id" text NOT NULL,
	"book_id" text NOT NULL,
	"series" text,
	"colors" jsonb NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cast_colors_library_id_book_id_pk" PRIMARY KEY("library_id","book_id")
);
--> statement-breakpoint
ALTER TABLE "cast_colors" ADD CONSTRAINT "cast_colors_library_id_libraries_id_fk" FOREIGN KEY ("library_id") REFERENCES "public"."libraries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cast_colors" ENABLE ROW LEVEL SECURITY;
