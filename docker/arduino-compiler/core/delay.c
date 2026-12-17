
/*
 * rOOm: delay() that lets the processor sleep instead of spinning.
 *
 * Appended to the core's wiring.c when the compilation image is built; the
 * original delay() above is renamed and left unused. The waiting is the same as
 * the original's, measured with micros(), but while more than 2 ms remain the
 * processor sleeps (idle mode, every timer keeps running) until the next
 * interrupt: Timer0 wakes it every 1.024 ms at the latest, and it never sleeps
 * past the end of the wait. On a real board it behaves like the original. In
 * the simulator, a sleeping processor executes nothing: time jumps from one
 * timer event to the next, so a program that mostly waits runs many times faster.
 *
 * It only sleeps with interrupts enabled: otherwise nothing would wake it.
 */
void delay(unsigned long ms)
{
	uint32_t start = micros();

	while (ms > 0) {
		yield();
		if (ms > 2 && (SREG & _BV(SREG_I))) {
			SMCR = _BV(SE);
			__asm__ __volatile__ ("sleep" ::: "memory");
			SMCR = 0;
		}
		while ( ms > 0 && (micros() - start) >= 1000) {
			ms--;
			start += 1000;
		}
	}
}
