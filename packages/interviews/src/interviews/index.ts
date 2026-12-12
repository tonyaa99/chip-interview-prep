import type { Interview } from "../types";
import { logicDesignInterview } from "./logic-design";
import { physicalInterview } from "./physical";
import { postSiliconInterview } from "./post-silicon";
import { verificationInterview } from "./verification";

export { logicDesignInterview, physicalInterview, postSiliconInterview, verificationInterview };

/** Every interview, in the order the picker lists them. */
export const interviews: Interview[] = [logicDesignInterview, verificationInterview, postSiliconInterview, physicalInterview];

export const getInterview = (id: string): Interview | undefined => interviews.find((i) => i.id === id);
