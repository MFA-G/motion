import { cancelFrame, frame } from ".."

describe("frame callback errors", () => {
    const originalReportError = (globalThis as any).reportError

    afterEach(() => {
        ;(globalThis as any).reportError = originalReportError
    })

    it("reports a throwing callback and keeps the rest of the frame running", () => {
        const error = new Error("boom")
        const reportError = jest.fn()
        ;(globalThis as any).reportError = reportError

        const order: string[] = []

        return new Promise<void>((resolve, reject) => {
            frame.read(() => {
                order.push("throws")
                throw error
            })

            frame.read(() => order.push("same-step"))

            frame.postRender(() => {
                order.push("first-frame-end")

                frame.read(() => {
                    order.push("second-frame")

                    const expected =
                        "throws,same-step,first-frame-end,second-frame"

                    if (order.join(",") !== expected) {
                        reject(
                            new Error(`Unexpected order: ${order.join(",")}`)
                        )
                    } else if (
                        reportError.mock.calls.length !== 1 ||
                        reportError.mock.calls[0][0] !== error
                    ) {
                        reject(
                            new Error(
                                `Expected the error to be reported once, got ${reportError.mock.calls.length} calls`
                            )
                        )
                    } else {
                        resolve()
                    }
                })
            })
        })
    })

    it("keeps a throwing keepAlive callback scheduled", () => {
        ;(globalThis as any).reportError = jest.fn()

        return new Promise<void>((resolve, reject) => {
            let calls = 0
            let guard: ReturnType<typeof setTimeout>

            const process = frame.render(() => {
                calls++

                if (calls === 3) {
                    cancelFrame(process)
                    clearTimeout(guard)
                    resolve()
                    return
                }

                throw new Error(`boom ${calls}`)
            }, true)

            guard = setTimeout(() => {
                cancelFrame(process)
                reject(
                    new Error(`The keepAlive callback only ran ${calls} times`)
                )
            }, 1000)
        })
    })

    it("re-throws outside the frame when reportError is unavailable", () => {
        delete (globalThis as any).reportError

        const scheduled: Array<() => void> = []
        const originalSetTimeout = globalThis.setTimeout

        ;(globalThis as any).setTimeout = (callback: () => void) => {
            scheduled.push(callback)
            return 0
        }

        const restore = () => {
            ;(globalThis as any).setTimeout = originalSetTimeout
        }

        return new Promise<void>((resolve, reject) => {
            const error = new Error("boom")

            frame.read(() => {
                throw error
            })

            frame.render(() => {
                restore()

                try {
                    expect(scheduled).toHaveLength(1)
                    expect(scheduled[0]).toThrow(error)
                    resolve()
                } catch (assertionError) {
                    reject(assertionError)
                }
            })
        }).finally(restore)
    })
})
