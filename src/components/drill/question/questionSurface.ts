import * as React from "react";

/**
 * True for anything inside `QuestionScreen`. The Reading Comprehension panes are
 * shared with blind review and Analytics, so they read this to know when to take
 * the question screen's look and when to keep the page's own.
 */
export const QuestionSurfaceContext = React.createContext(false);

export const useOnQuestionScreen = () => React.useContext(QuestionSurfaceContext);
