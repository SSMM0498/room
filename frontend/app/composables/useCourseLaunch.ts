/**
 * A course started from the end of another one plays at once, in this workshop or in
 * the other; a course opened from a link waits for the play button.
 */
export function useCourseLaunch() {
  const asked = useState('course-launch', () => '');
  return {
    /** The course asked for, while it is fetched. */
    launching: readonly(asked),
    ask: (id: string) => { asked.value = id; },
    /** Whether this course was started that way. Says it once. */
    launched: (id: string): boolean => {
      const yes = asked.value === id;
      asked.value = '';
      return yes;
    },
  };
}
