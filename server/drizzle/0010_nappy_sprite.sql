CREATE TYPE "public"."pair_reason_kind" AS ENUM('golden', 'compatible', 'challenging');--> statement-breakpoint
CREATE TABLE "mbti_type_pair_reason" (
	"type_code" text NOT NULL,
	"kind" "pair_reason_kind" NOT NULL,
	"summary" text NOT NULL,
	"love" text NOT NULL,
	"friend" text NOT NULL,
	"work" text NOT NULL,
	CONSTRAINT "mbti_type_pair_reason_type_code_kind_pk" PRIMARY KEY("type_code","kind"),
	CONSTRAINT "mbti_type_pair_reason_summary_not_blank" CHECK ("mbti_type_pair_reason"."summary" ~ '[^[:space:]]'),
	CONSTRAINT "mbti_type_pair_reason_love_not_blank" CHECK ("mbti_type_pair_reason"."love" ~ '[^[:space:]]'),
	CONSTRAINT "mbti_type_pair_reason_friend_not_blank" CHECK ("mbti_type_pair_reason"."friend" ~ '[^[:space:]]'),
	CONSTRAINT "mbti_type_pair_reason_work_not_blank" CHECK ("mbti_type_pair_reason"."work" ~ '[^[:space:]]')
);
--> statement-breakpoint
ALTER TABLE "mbti_type_pair_reason" ADD CONSTRAINT "mbti_type_pair_reason_type_code_mbti_type_info_type_code_fk" FOREIGN KEY ("type_code") REFERENCES "public"."mbti_type_info"("type_code") ON DELETE no action ON UPDATE no action;