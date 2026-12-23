ALTER TABLE "test_result" DROP CONSTRAINT "test_result_ei_score_range";--> statement-breakpoint
ALTER TABLE "test_result" DROP CONSTRAINT "test_result_sn_score_range";--> statement-breakpoint
ALTER TABLE "test_result" DROP CONSTRAINT "test_result_tf_score_range";--> statement-breakpoint
ALTER TABLE "test_result" DROP CONSTRAINT "test_result_jp_score_range";--> statement-breakpoint
ALTER TABLE "test_result" ADD CONSTRAINT "test_result_ei_score_range" CHECK ("test_result"."ei_score" BETWEEN -18 AND 18);--> statement-breakpoint
ALTER TABLE "test_result" ADD CONSTRAINT "test_result_sn_score_range" CHECK ("test_result"."sn_score" BETWEEN -18 AND 18);--> statement-breakpoint
ALTER TABLE "test_result" ADD CONSTRAINT "test_result_tf_score_range" CHECK ("test_result"."tf_score" BETWEEN -18 AND 18);--> statement-breakpoint
ALTER TABLE "test_result" ADD CONSTRAINT "test_result_jp_score_range" CHECK ("test_result"."jp_score" BETWEEN -18 AND 18);