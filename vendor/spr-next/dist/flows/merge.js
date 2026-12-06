import { Merge, PreparedMerge } from "../transaction/instructions/builders.js";
import { deriveAnswers, wipeByteAnswers } from "../transaction/wallet/key-batch.js";
export async function prepareMerge(input, context) {
    const firstNullifier = input.inputs[0]?.nullifier();
    if (firstNullifier === undefined)
        throw input.invalidAnswers();
    const slots = PreparedMerge.dummySlots(input.inputs.length);
    const answers = await input.keys.derive([
        { kind: "mergeOutputBlinding", firstNullifier },
        { kind: "mergePrivateTxBlinding", firstNullifier },
        { kind: "mergeOutputKey", firstNullifier },
        ...slots.map((slotIndex) => ({
            kind: "mergeDummyNullifier",
            firstNullifier,
            slotIndex,
        })),
    ], context);
    try {
        const [outputBlinding, privateTxBlinding, outputKey, ...dummyNullifiers] = deriveAnswers(answers, 3 + slots.length, input.invalidAnswers);
        if (outputBlinding === undefined ||
            privateTxBlinding === undefined ||
            outputKey === undefined) {
            throw input.invalidAnswers();
        }
        return new Merge({
            address: input.keys.address(),
            inputs: input.inputs,
            outputBlinding,
            privateTxBlinding,
            outputKey,
            dummyNullifiers,
            ...(input.outputTreeId === undefined ? {} : { outputTreeId: input.outputTreeId }),
            ...(input.ring === undefined ? {} : { ring: input.ring }),
        }).prepare();
    }
    finally {
        wipeByteAnswers(answers);
    }
}
