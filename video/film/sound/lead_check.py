"""Find sustained collisions between explicitly labelled foreground sounds."""
from itertools import combinations

import numpy as np


class LeadCheck:
    def __init__(self, sample_rate, samples):
        self.samples = samples
        self.rate = sample_rate
        self.block = max(1, round(sample_rate * 0.02))
        self.tracks = {}

    def add(self, name, signal, start):
        first = max(0, start)
        end = min(self.samples, start + signal.shape[-1])
        if end <= first:
            return
        size = self.block
        low, high = first // size, (end + size - 1) // size
        power = np.zeros((high - low) * size)
        power[first - low * size : end - low * size] = np.max(
            signal[:, first - start : end - start] ** 2, axis=0
        )
        blocks = power.reshape(-1, size).mean(axis=1)
        track = self.tracks.setdefault(name, np.zeros((self.samples + size - 1) // size))
        np.maximum(track[low:high], blocks, out=track[low:high])

    def collisions(self):
        seconds = self.block / self.rate
        audibility = 10 ** (-42 / 10)
        balance = 10 ** (12 / 10)
        for (name, a), (other, b) in combinations(self.tracks.items(), 2):
            loudest = np.maximum(a, b)
            quietest = np.minimum(a, b)
            active = (quietest >= audibility) & (loudest <= quietest * balance)
            starts, ends = np.flatnonzero(np.diff(active, prepend=False, append=False)).reshape(-1, 2).T
            for first, end in zip(starts, ends):
                if (end - first) * seconds >= 0.10 - 1e-9:
                    yield name, other, first * seconds, min(end * seconds, self.samples / self.rate)
