import { Schema, model } from 'mongoose';

/** Atomic sequence generator for human-friendly incident numbers (INC-1001, INC-1002, ...). */
const counterSchema = new Schema({
  _id: { type: String, required: true },
  seq: { type: Number, required: true },
});

export const CounterModel = model('Counter', counterSchema);

const FIRST_INCIDENT_NUMBER = 1001;

export async function nextSequence(name: string): Promise<number> {
  // $inc on a single document is atomic, so concurrent callers always get different numbers.
  const counter = await CounterModel.findOneAndUpdate(
    { _id: name },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
  ).lean();
  return FIRST_INCIDENT_NUMBER - 1 + counter!.seq;
}
