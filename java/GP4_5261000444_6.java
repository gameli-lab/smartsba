// Q6. Factorial & Prime Check (For loop)
// Write a program that accepts an integer n and:
// Computes and prints n! (use long)
// Checks whether n is prime (check divisors only up to √n)
// Handle negative input appropriately.

import java.util.Scanner;

public class GP4_5261000444_6{
    public static void main(String[] args) {
        Scanner input = new Scanner(System.in);
        System.out.print("Enter a number: ");
        int n = input.nextInt();
        long fact = 1;
        if (n < 0) {
            System.out.println("factorial is not defined for negative numbers.");
            System.out.println(n + " is not a prime number.");
        } else {
            for (int i = 1; i <= n; i++) {
                fact *= i;
            }
            System.out.println(n + "! = " + fact);

            boolean isPrime = true;
            if (n <= 1) {
                isPrime = false;
            } else {
                for (int i = 2; i <= Math.sqrt(n); i++) {
                    if (n % i == 0) {
                        isPrime = false;
                        break;
                    }
                }
            }

            if (isPrime) {
                System.out.println(n + " is a prime number.");
            } else {
                System.out.println(n + " is not a prime number.");
            }
        }
        input.close();
    }
}